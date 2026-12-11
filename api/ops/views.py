import hmac
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.db import connection
from django.db.models import Count, Sum
from django.db.models.functions import TruncDate
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework.permissions import AllowAny, IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from ledger import integrity
from ledger.models import Account, JournalEntry, Posting
from users.models import User

from . import demo


class HealthView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(tags=["ops"], summary="Health check", responses=OpenApiTypes.OBJECT)
    def get(self, request):
        with connection.cursor() as c:
            c.execute("SELECT 1")
        return Response({"status": "ok", "demo_mode": settings.DEMO_MODE})


class IntegrityView(APIView):
    permission_classes = [IsAdminUser]

    @extend_schema(tags=["ops"], summary="Prove the ledger balances (staff)", responses=OpenApiTypes.OBJECT)
    def get(self, request):
        return Response(integrity.check())


class SummaryView(APIView):
    """Back-office overview for staff."""
    permission_classes = [IsAdminUser]

    @extend_schema(tags=["ops"], summary="Back-office overview (staff)", responses=OpenApiTypes.OBJECT)
    def get(self, request):
        since = timezone.now() - timedelta(days=13)
        days = (
            Posting.objects.filter(account__kind=Account.WALLET, account__asset_id="NGN", amount__gt=0, created_at__gte=since)
            .annotate(day=TruncDate("created_at", tzinfo=timezone.get_current_timezone()))
            .values("day", "entry__kind").annotate(total=Sum("amount")).order_by("day")
        )
        volume: dict[str, dict] = {}
        for row in days:
            d = volume.setdefault(row["day"].isoformat(), {"day": row["day"].isoformat()})
            d[row["entry__kind"]] = str(row["total"].quantize(Decimal("0.01")))
        recent = JournalEntry.objects.select_related("initiated_by").order_by("-created_at")[:12]
        return Response({
            "customers": User.objects.filter(is_staff=False).count(),
            "by_tier": {str(r["kyc_tier"]): r["n"] for r in User.objects.filter(is_staff=False).values("kyc_tier").annotate(n=Count("id"))},
            "entries": JournalEntry.objects.count(),
            "volume_by_day": list(volume.values()),
            "recent": [
                {"reference": e.reference, "kind": e.kind, "description": e.description, "created_at": e.created_at,
                 "by": e.initiated_by.short_name if e.initiated_by else None}
                for e in recent
            ],
            "integrity": integrity.check(),
        })


class ResetDemoView(APIView):
    """Daily Vercel cron. Vercel sends `Authorization: Bearer <CRON_SECRET>`."""
    permission_classes = [AllowAny]
    authentication_classes: list = []

    @extend_schema(tags=["ops"], summary="Daily demo reset (Vercel cron)", responses=OpenApiTypes.OBJECT)
    def get(self, request):
        expected = f"Bearer {settings.CRON_SECRET}"
        given = request.headers.get("Authorization", "")
        if not settings.DEMO_MODE or not settings.CRON_SECRET or not hmac.compare_digest(given, expected):
            return Response({"detail": "Forbidden."}, status=403)
        demo.reset()
        return Response({"status": "reset"})


class SentryTestError(Exception):
    """Raised on purpose by SentryTestView."""


class SentryTestView(APIView):
    """Staff-only: crash on purpose so the error-tracking pipeline (and its scrubbing) can be checked."""

    permission_classes = [IsAdminUser]

    @extend_schema(tags=["ops"], summary="Raise a test error for Sentry (staff)", request=OpenApiTypes.OBJECT, responses={500: OpenApiTypes.OBJECT})
    def post(self, request):
        pin = request.data.get("pin")  # noqa: F841 - deliberately a local variable, to prove frame vars are scrubbed
        raise SentryTestError("Kobo Vault Sentry test (API): this error was raised on purpose")
