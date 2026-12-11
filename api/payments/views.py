import json
import logging
from decimal import Decimal

from django.conf import settings
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from ledger.models import Account, JournalEntry
from ledger.serializers import receipt
from users.pin import verify_pin

from . import paystack, services
from .models import Deposit

log = logging.getLogger(__name__)

NAIRA = {"max_digits": 14, "decimal_places": 2}


class MoneyView(APIView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "money"


class TransferIn(serializers.Serializer):
    account_number = serializers.CharField(max_length=10)
    amount = serializers.DecimalField(min_value=Decimal("100"), **NAIRA)
    narration = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")
    pin = serializers.CharField(write_only=True)
    idempotency_key = serializers.CharField(max_length=60, required=False, allow_blank=True)


class WithdrawIn(serializers.Serializer):
    amount = serializers.DecimalField(min_value=Decimal("100"), **NAIRA)
    bank_name = serializers.CharField(max_length=60)
    account_number = serializers.RegexField(r"^\d{10}$", error_messages={"invalid": "Enter the 10-digit account number."})
    account_name = serializers.CharField(max_length=120)
    pin = serializers.CharField(write_only=True)
    idempotency_key = serializers.CharField(max_length=60, required=False, allow_blank=True)


class DepositIn(serializers.Serializer):
    amount = serializers.DecimalField(min_value=Decimal("100"), max_value=Decimal("5000000"), **NAIRA)
    method = serializers.ChoiceField(choices=[Deposit.PAYSTACK, Deposit.DEMO])


def deposit_out(d: Deposit) -> dict:
    return {
        "reference": d.reference, "amount": str(d.amount), "method": d.method, "status": d.status,
        "authorization_url": d.authorization_url or None, "failure_reason": d.failure_reason or None,
        "created_at": d.created_at, "completed_at": d.completed_at,
        "receipt": receipt(d.entry, d.user) if d.entry_id else None,
    }


class PaymentsConfigView(APIView):
    @extend_schema(tags=["payments"], summary="Which deposit methods are available", responses=OpenApiTypes.OBJECT)
    def get(self, request):
        return Response({
            "paystack_enabled": paystack.enabled(),
            "demo_funding": settings.DEMO_MODE,
            "demo_daily_cap": str(settings.DEMO_DEPOSIT_DAILY_CAP),
            "demo_funded_today": str(services.demo_funded_today(request.user)),
        })


class ResolveView(APIView):
    @extend_schema(tags=["payments"], summary="Look up the name on an account number (?account_number=)", responses=OpenApiTypes.OBJECT)
    def get(self, request):
        acc = services.resolve(request.query_params.get("account_number", ""))
        return Response({
            "account_number": acc.number, "name": acc.owner.short_name,
            "is_self": acc.owner_id == request.user.pk,
        })


class RecentPayeesView(APIView):
    @extend_schema(tags=["payments"], summary="People you've recently sent money to or received from", responses=OpenApiTypes.OBJECT)
    def get(self, request):
        mine = Account.objects.filter(owner=request.user, asset_id="NGN").values_list("number", flat=True).first()
        seen, out = set(), []
        for meta in JournalEntry.objects.filter(kind=JournalEntry.TRANSFER, postings__account__owner=request.user)                 .order_by("-created_at").values_list("metadata", flat=True)[:40]:
            for side in ("to", "from"):
                party = (meta or {}).get(side) or {}
                number = party.get("account_number")
                if number and number != mine and number not in seen:
                    seen.add(number)
                    out.append({"name": party.get("name", ""), "account_number": number})
        if not out and settings.DEMO_MODE:  # new sign-ups: suggest the demo customers to try a transfer
            demo = Account.objects.filter(asset_id="NGN", owner__is_demo=True, owner__is_staff=False)                 .exclude(owner=request.user).select_related("owner")
            out = [{"name": a.owner.short_name, "account_number": a.number, "demo": True} for a in demo]
        return Response(out[:6])


class TransferView(MoneyView):
    @extend_schema(tags=["payments"], request=TransferIn, summary="Send naira to another Kobo Vault account", responses=OpenApiTypes.OBJECT)
    def post(self, request):
        s = TransferIn(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        verify_pin(request.user, d["pin"])  # outside the money transaction, see users.pin
        entry = services.transfer(request.user, account_number=d["account_number"], amount=d["amount"],
                                  narration=d["narration"], idempotency_key=d.get("idempotency_key"))
        return Response(receipt(entry, request.user), status=201)


class WithdrawView(MoneyView):
    @extend_schema(tags=["payments"], request=WithdrawIn, summary="Withdraw to another bank (simulated payout)", responses=OpenApiTypes.OBJECT)
    def post(self, request):
        s = WithdrawIn(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        verify_pin(request.user, d["pin"])
        entry = services.withdraw(request.user, amount=d["amount"], bank_name=d["bank_name"],
                                  account_number=d["account_number"], account_name=d["account_name"],
                                  idempotency_key=d.get("idempotency_key"))
        return Response(receipt(entry, request.user), status=201)


class DepositView(MoneyView):
    @extend_schema(tags=["payments"], summary="Recent deposits", responses=OpenApiTypes.OBJECT)
    def get(self, request):
        return Response([deposit_out(d) for d in request.user.deposits.select_related("entry")[:20]])

    @extend_schema(tags=["payments"], request=DepositIn, summary="Start a deposit: Paystack test checkout or demo funds", responses=OpenApiTypes.OBJECT)
    def post(self, request):
        s = DepositIn(data=request.data)
        s.is_valid(raise_exception=True)
        deposit = services.start_deposit(request.user, **s.validated_data)
        return Response(deposit_out(deposit), status=201)


class DepositDetailView(APIView):
    @extend_schema(tags=["payments"], operation_id="deposit_detail", summary="Deposit status (re-verifies with Paystack while pending)", responses=OpenApiTypes.OBJECT)
    def get(self, request, reference):
        deposit = Deposit.objects.filter(user=request.user, reference=reference).first()
        if not deposit:
            return Response({"detail": "Deposit not found."}, status=404)
        return Response(deposit_out(services.refresh_from_paystack(deposit)))


class PaystackWebhookView(APIView):
    """Paystack calls this when a charge succeeds. Signed with HMAC-SHA512 of the raw body."""
    permission_classes = [AllowAny]
    authentication_classes: list = []

    @extend_schema(tags=["payments"], request=OpenApiTypes.OBJECT, summary="Paystack webhook (HMAC-SHA512 signed)", responses=OpenApiTypes.OBJECT)
    def post(self, request):
        raw = request.body
        if not paystack.valid_signature(raw, request.headers.get("x-paystack-signature", "")):
            return Response({"detail": "Invalid signature."}, status=401)
        event = json.loads(raw or b"{}")
        if event.get("event") == "charge.success":
            data = event.get("data") or {}
            ref = data.get("reference", "")
            if Deposit.objects.filter(reference=ref, method=Deposit.PAYSTACK).exists():
                services.complete_deposit(ref, paid_kobo=int(data.get("amount", 0)))
            else:
                log.warning("Paystack webhook for unknown reference %s", ref)
        return Response({"received": True})
