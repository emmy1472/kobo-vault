"""Money movements in naira. Each one is a single balanced journal entry."""

import secrets
from datetime import datetime, time
from decimal import Decimal

from django.conf import settings
from django.db import transaction
from django.db.models import Sum
from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError

from ledger import limits
from ledger.models import Account, JournalEntry
from ledger.services import NGN, Line, is_valid_account_number, post_entry, system_account, wallet

from . import paystack
from .models import Deposit

EXTERNAL_PAYSTACK = "external:paystack"  # money arriving from card/bank via Paystack
EXTERNAL_DEMO = "external:demo-funding"  # play money for the demo
EXTERNAL_PAYOUTS = "external:bank-payouts"  # money leaving to other banks


def scoped_key(user, key: str | None, prefix: str) -> str | None:
    """Namespace client idempotency keys per user so one user's key can't collide with another's."""
    key = (key or "").strip()
    return f"{prefix}:{user.pk}:{key[:60]}" if key else None


def resolve(number: str) -> Account:
    number = (number or "").strip()
    if not is_valid_account_number(number):
        raise ValidationError({"account_number": "That isn't a valid Kobo Vault account number. Check the digits."})
    try:
        return Account.objects.select_related("owner").get(number=number, asset_id=NGN, owner__is_active=True)
    except Account.DoesNotExist:
        raise NotFound("No Kobo Vault account has this number.")


def transfer(sender, *, account_number: str, amount: Decimal, narration: str, idempotency_key: str | None):
    key = scoped_key(sender, idempotency_key, "transfer")
    if key and (done := JournalEntry.objects.filter(idempotency_key=key).first()):
        return done
    to = resolve(account_number)
    if to.owner_id == sender.pk:
        raise ValidationError({"account_number": "You can't send money to your own account."})
    limits.check_outflow(sender, amount)
    limits.check_inflow(to.owner, to.balance, amount, own=False)
    src = wallet(sender, NGN)
    narration = narration.strip() or "Transfer"
    entry, _ = post_entry(
        kind=JournalEntry.TRANSFER, initiated_by=sender, idempotency_key=key,
        description=narration,
        lines=[Line(src, -amount), Line(to, amount)],
        metadata={
            "from": {"name": sender.short_name, "account_number": src.number},
            "to": {"name": to.owner.short_name, "account_number": to.number},
            "narration": narration,
        },
    )
    return entry


def withdraw(user, *, amount: Decimal, bank_name: str, account_number: str, account_name: str, idempotency_key: str | None):
    """Pay out to another Nigerian bank. Simulated: the money leaves the ledger to the payouts
    account straight away; a real integration would hold it in a pending state until the
    payout provider confirmed."""
    key = scoped_key(user, idempotency_key, "withdraw")
    if key and (done := JournalEntry.objects.filter(idempotency_key=key).first()):
        return done
    limits.check_outflow(user, amount)
    entry, _ = post_entry(
        kind=JournalEntry.WITHDRAWAL, initiated_by=user, idempotency_key=key,
        description=f"Withdrawal to {bank_name}",
        lines=[Line(wallet(user, NGN), -amount), Line(system_account(EXTERNAL_PAYOUTS, NGN), amount)],
        metadata={"bank": {"name": bank_name, "account_number": account_number, "account_name": account_name}, "simulated": True},
    )
    return entry


def _new_reference() -> str:
    return "KVD" + secrets.token_hex(8).upper()


def demo_funded_today(user) -> Decimal:
    start = timezone.make_aware(datetime.combine(timezone.localdate(), time.min))
    return Deposit.objects.filter(user=user, method=Deposit.DEMO, status=Deposit.SUCCESS, created_at__gte=start) \
        .aggregate(s=Sum("amount"))["s"] or Decimal("0")


def start_deposit(user, *, amount: Decimal, method: str) -> Deposit:
    own = wallet(user, NGN)
    limits.check_inflow(user, own.balance, amount, own=True)
    if method == Deposit.DEMO:
        if not settings.DEMO_MODE:
            raise ValidationError({"method": "Demo funding is switched off."})
        if demo_funded_today(user) + amount > settings.DEMO_DEPOSIT_DAILY_CAP:
            raise ValidationError({"amount": f"Demo funding is capped at {limits.naira(settings.DEMO_DEPOSIT_DAILY_CAP)} a day."})
        deposit = Deposit.objects.create(reference=_new_reference(), user=user, amount=amount, method=method)
        return complete_deposit(deposit.reference, paid_kobo=int(amount * 100))

    if not paystack.enabled():
        raise ValidationError({"method": "Card payments (Paystack test mode) aren't configured on this server."})
    deposit = Deposit.objects.create(reference=_new_reference(), user=user, amount=amount, method=Deposit.PAYSTACK)
    try:
        data = paystack.initialize(
            email=user.email, amount_kobo=int(amount * 100), reference=deposit.reference,
            callback_url=f"{settings.FRONTEND_URL}/add-money?reference={deposit.reference}",
        )
    except paystack.PaystackError as e:
        deposit.status, deposit.failure_reason = Deposit.FAILED, str(e)[:200]
        deposit.save(update_fields=["status", "failure_reason"])
        raise ValidationError({"detail": str(e)})
    deposit.authorization_url = data["authorization_url"]
    deposit.save(update_fields=["authorization_url"])
    return deposit


def complete_deposit(reference: str, *, paid_kobo: int) -> Deposit:
    """Credit a confirmed deposit. Safe to call any number of times (webhook + verify + retries)."""
    with transaction.atomic():
        deposit = Deposit.objects.select_for_update().select_related("user").get(reference=reference)
        if deposit.status == Deposit.SUCCESS:
            return deposit
        if paid_kobo != int(deposit.amount * 100):
            deposit.status, deposit.failure_reason = Deposit.FAILED, "Amount paid doesn't match the deposit."
            deposit.completed_at = timezone.now()
            deposit.save(update_fields=["status", "failure_reason", "completed_at"])
            return deposit
        source = EXTERNAL_DEMO if deposit.method == Deposit.DEMO else EXTERNAL_PAYSTACK
        entry, _ = post_entry(
            kind=JournalEntry.DEPOSIT, initiated_by=deposit.user, idempotency_key=f"deposit:{deposit.reference}",
            description="Demo funds" if deposit.method == Deposit.DEMO else "Card deposit (Paystack test)",
            lines=[Line(system_account(source, NGN), -deposit.amount), Line(wallet(deposit.user, NGN), deposit.amount)],
            metadata={"method": deposit.method, "deposit_reference": deposit.reference},
        )
        deposit.entry, deposit.status, deposit.completed_at = entry, Deposit.SUCCESS, timezone.now()
        deposit.save(update_fields=["entry", "status", "completed_at"])
        return deposit


def refresh_from_paystack(deposit: Deposit) -> Deposit:
    if deposit.status != Deposit.PENDING or deposit.method != Deposit.PAYSTACK:
        return deposit
    try:
        data = paystack.verify(deposit.reference)
    except paystack.PaystackError:
        return deposit
    if data.get("status") == "success":
        return complete_deposit(deposit.reference, paid_kobo=int(data.get("amount", 0)))
    if data.get("status") in {"failed", "reversed"}:
        deposit.status, deposit.failure_reason = Deposit.FAILED, f"Payment {data['status']}"
        deposit.save(update_fields=["status", "failure_reason"])
    return deposit
