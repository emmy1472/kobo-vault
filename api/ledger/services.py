"""The only code allowed to move value. Everything else calls post_entry()."""

import secrets
from collections import defaultdict
from dataclasses import dataclass
from decimal import Decimal

from django.db import IntegrityError, transaction
from rest_framework.exceptions import APIException

from .models import Account, Asset, JournalEntry, Posting

NGN = "NGN"
NUBAN_WEIGHTS = (3, 7, 3, 3, 7, 3, 3, 7, 3)


class InsufficientFunds(APIException):
    status_code = 422
    default_code = "insufficient_funds"
    default_detail = "Insufficient balance."


class UnbalancedEntry(Exception):
    """Postings don't sum to zero for some asset: a programming error, never a user error."""


@dataclass(frozen=True)
class Line:
    account: Account
    amount: Decimal


# ---- account numbers ---------------------------------------------------------

def check_digit(serial: str) -> str:
    total = sum(int(d) * w for d, w in zip(serial, NUBAN_WEIGHTS))
    return str((10 - total % 10) % 10)


def is_valid_account_number(number: str) -> bool:
    return len(number) == 10 and number.isdigit() and check_digit(number[:9]) == number[9]


def new_account_number() -> str:
    while True:
        serial = "8" + "".join(secrets.choice("0123456789") for _ in range(8))
        number = serial + check_digit(serial)
        if not Account.objects.filter(number=number).exists():
            return number


# ---- accounts ----------------------------------------------------------------

def open_wallets(user) -> list[Account]:
    """One wallet per asset. Idempotent."""
    wallets = []
    for asset in Asset.objects.all():
        wallet, _ = Account.objects.get_or_create(
            owner=user, asset=asset,
            defaults={"kind": Account.WALLET, "number": new_account_number() if asset.code == NGN else None},
        )
        wallets.append(wallet)
    return wallets


def wallet(user, asset_code: str) -> Account:
    return Account.objects.get(owner=user, asset_id=asset_code)


def system_account(code: str, asset_code: str, allow_negative: bool = True) -> Account:
    account, _ = Account.objects.get_or_create(
        kind=Account.SYSTEM, code=code, asset_id=asset_code, defaults={"allow_negative": allow_negative}
    )
    return account


# ---- posting -----------------------------------------------------------------

def post_entry(*, kind: str, lines: list[Line], description: str = "", initiated_by=None,
               idempotency_key: str | None = None, metadata: dict | None = None) -> tuple[JournalEntry, bool]:
    """Record a balanced journal entry atomically. Returns (entry, created).

    - Postings must sum to zero per asset.
    - Touched accounts are locked in primary-key order, so two concurrent entries over the
      same accounts can't deadlock, and balances are checked against the locked rows.
    - Re-using an idempotency key returns the original entry instead of moving money again.
    """
    if idempotency_key:
        existing = JournalEntry.objects.filter(idempotency_key=idempotency_key).first()
        if existing:
            return existing, False

    totals: dict[str, Decimal] = defaultdict(Decimal)
    for line in lines:
        if line.amount == 0:
            raise UnbalancedEntry("Zero-amount posting")
        totals[line.account.asset_id] += line.amount
    if any(total != 0 for total in totals.values()):
        raise UnbalancedEntry(f"Entry does not balance: {dict(totals)}")

    try:
        with transaction.atomic():
            ids = sorted({line.account.pk for line in lines})
            locked = {a.pk: a for a in Account.objects.select_for_update().filter(pk__in=ids).order_by("pk")}
            for line in lines:  # apply in order so an account debited twice is checked cumulatively
                acc = locked[line.account.pk]
                acc.balance += line.amount
                if acc.balance < 0 and not acc.allow_negative:
                    raise InsufficientFunds(
                        "Insufficient balance." if acc.asset_id == NGN else f"Insufficient {acc.asset_id} balance."
                    )
            entry = JournalEntry.objects.create(
                kind=kind, description=description[:200], initiated_by=initiated_by,
                idempotency_key=idempotency_key or None, metadata=metadata or {},
            )
            running = {pk: locked[pk].balance - sum(l.amount for l in lines if l.account.pk == pk) for pk in ids}
            for line in lines:
                running[line.account.pk] += line.amount
                Posting.objects.create(entry=entry, account_id=line.account.pk, amount=line.amount,
                                       balance_after=running[line.account.pk])
            for acc in locked.values():
                acc.save(update_fields=["balance"])
    except IntegrityError:
        # A concurrent request with the same idempotency key won the race.
        if idempotency_key:
            existing = JournalEntry.objects.filter(idempotency_key=idempotency_key).first()
            if existing:
                return existing, False
        raise
    for line in lines:  # keep callers' objects in step with the database
        line.account.balance = locked[line.account.pk].balance
    return entry, True
