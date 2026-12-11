"""Prove the books balance: re-derive everything from postings and compare.

The database only groups and sums; every comparison happens here in Python at the ledger's
precision (8 dp). SQLite sums decimals as floating point, so comparing inside SQL would report
false mismatches like 0.00273263 != 0.00273263000000000001.
"""

from collections import defaultdict
from decimal import Decimal

from django.db.models import Sum

from .models import Account, Asset, Posting

PRECISION = Decimal("1e-8")


def q(value) -> Decimal:
    return Decimal(str(value or 0)).quantize(PRECISION)


def check() -> dict:
    # 1. Every journal entry sums to zero per asset.
    unbalanced = sorted({
        str(g["entry_id"])
        for g in Posting.objects.values("entry_id", "account__asset_id").annotate(total=Sum("amount"))
        if q(g["total"]) != 0
    })

    # 2. Every cached balance equals the sum of that account's postings.
    derived = {g["account_id"]: q(g["total"]) for g in Posting.objects.values("account_id").annotate(total=Sum("amount"))}
    accounts = list(Account.objects.values("pk", "asset_id", "kind", "balance"))
    mismatched = [a["pk"] for a in accounts if q(a["balance"]) != derived.get(a["pk"], Decimal("0.00000000"))]

    # 3. Across the whole system each asset nets to zero (customer money = what came in from outside).
    totals: dict[tuple[str, str], Decimal] = defaultdict(Decimal)
    for a in accounts:
        totals[(a["asset_id"], a["kind"])] += q(a["balance"])
    per_asset = []
    for asset in Asset.objects.all():
        customers, system = totals[(asset.code, Account.WALLET)], totals[(asset.code, Account.SYSTEM)]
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
        "accounts_checked": len(accounts),
        "unbalanced_entries": unbalanced[:20],
        "mismatched_accounts": mismatched[:20],
        "assets": per_asset,
    }
