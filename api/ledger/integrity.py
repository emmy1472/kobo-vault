"""Prove the books balance: re-derive everything from postings and compare."""

from decimal import Decimal

from django.db.models import F, OuterRef, Subquery, Sum, Value
from django.db.models.functions import Coalesce

from .models import Account, Asset, Posting


def check() -> dict:
    # 1. Every journal entry sums to zero per asset.
    groups = Posting.objects.values("entry_id", "account__asset_id").annotate(total=Sum("amount")).exclude(total=0)
    unbalanced = [g["entry_id"] for g in groups[:20]]

    # 2. Every cached balance equals the sum of that account's postings.
    posted = Posting.objects.filter(account=OuterRef("pk")).values("account").annotate(s=Sum("amount")).values("s")
    mismatched = list(
        Account.objects.annotate(derived=Coalesce(Subquery(posted), Value(Decimal("0"))))
        .exclude(balance=F("derived")).values_list("pk", flat=True)[:20]
    )

    # 3. Across the whole system, each asset nets to zero (customer money = what came in from outside).
    per_asset = []
    for asset in Asset.objects.all():
        rows = Account.objects.filter(asset=asset)
        customers = rows.filter(kind=Account.WALLET).aggregate(s=Sum("balance"))["s"] or Decimal("0")
        system = rows.filter(kind=Account.SYSTEM).aggregate(s=Sum("balance"))["s"] or Decimal("0")
        per_asset.append({
            "asset": asset.code,
            "customer_balances": asset.fmt(customers),
            "system_balances": asset.fmt(system),
            "net": asset.fmt(customers + system),
        })

    ok = not unbalanced and not mismatched and all(Decimal(a["net"]) == 0 for a in per_asset)
    return {
        "ok": ok,
        "postings_checked": Posting.objects.count(),
        "accounts_checked": Account.objects.count(),
        "unbalanced_entries": [str(e) for e in unbalanced],
        "mismatched_accounts": mismatched,
        "assets": per_asset,
    }
