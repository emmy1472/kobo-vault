"""KYC tier limits on money leaving (transfers, withdrawals) and on how much a tier-1 wallet may hold."""

from datetime import datetime, time
from decimal import Decimal

from django.conf import settings
from django.db.models import Sum
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from .models import JournalEntry, Posting

OUTFLOW_KINDS = (JournalEntry.TRANSFER, JournalEntry.WITHDRAWAL)


def naira(amount: Decimal) -> str:
    return f"₦{amount:,.2f}"


def limits_for(user) -> dict:
    return settings.KYC_LIMITS[user.kyc_tier]


def spent_today(user) -> Decimal:
    start = timezone.make_aware(datetime.combine(timezone.localdate(), time.min))
    total = Posting.objects.filter(
        account__owner=user, account__asset_id="NGN", amount__lt=0,
        entry__kind__in=OUTFLOW_KINDS, created_at__gte=start,
    ).aggregate(s=Sum("amount"))["s"] or Decimal("0")
    return -total


def check_outflow(user, amount: Decimal) -> None:
    lim = limits_for(user)
    if amount > lim["single"]:
        raise ValidationError({"amount": f"Tier {user.kyc_tier} accounts can send up to {naira(lim['single'])} per transaction. Upgrade your KYC tier to send more."})
    used = spent_today(user)
    if used + amount > lim["daily"]:
        left = max(Decimal("0"), lim["daily"] - used)
        raise ValidationError({"amount": f"This would pass your daily limit of {naira(lim['daily'])}. You can send {naira(left)} more today."})


def check_inflow(user, wallet_balance: Decimal, amount: Decimal, *, own: bool) -> None:
    cap = limits_for(user)["max_balance"]
    if cap is not None and wallet_balance + amount > cap:
        if own:
            raise ValidationError({"amount": f"Tier 1 wallets can hold up to {naira(cap)}. Verify your BVN to lift this cap."})
        raise ValidationError({"amount": "The recipient can't receive this amount right now."})
