"""Double-entry ledger.

Every movement of value is a JournalEntry made of Postings that sum to zero per asset.
Account.balance is a cached running total, updated in the same database transaction as the
postings (rows locked with SELECT ... FOR UPDATE), and can always be re-derived from them:
see ledger.integrity.
"""

import uuid
from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import Q

AMOUNT = {"max_digits": 28, "decimal_places": 8}


class Asset(models.Model):
    FIAT, CRYPTO = "fiat", "crypto"

    code = models.CharField(max_length=10, primary_key=True)  # NGN, BTC, ...
    name = models.CharField(max_length=40)
    kind = models.CharField(max_length=10, choices=[(FIAT, "Fiat"), (CRYPTO, "Crypto")])
    decimals = models.PositiveSmallIntegerField()  # display/rounding precision
    coingecko_id = models.CharField(max_length=40, blank=True)
    sort = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["sort"]

    def __str__(self):
        return self.code

    def quantize(self, amount) -> Decimal:
        return Decimal(amount).quantize(Decimal(1).scaleb(-self.decimals))

    def fmt(self, amount) -> str:
        """Fixed-point string for the API ("0.00000000", never "0E-8")."""
        return format(self.quantize(amount), "f")


class Account(models.Model):
    WALLET, SYSTEM = "wallet", "system"

    owner = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT, related_name="accounts")
    asset = models.ForeignKey(Asset, on_delete=models.PROTECT, related_name="accounts")
    kind = models.CharField(max_length=10, choices=[(WALLET, "Customer wallet"), (SYSTEM, "System account")])
    # System accounts are named, e.g. "external:paystack" (money entering from Paystack).
    code = models.CharField(max_length=40, blank=True)
    # 10-digit, NUBAN-style number with a check digit; naira wallets only.
    number = models.CharField(max_length=10, unique=True, null=True, blank=True)
    balance = models.DecimalField(default=Decimal("0"), **AMOUNT)
    # Only accounts that stand for the outside world (or the house trading desk) may go negative.
    allow_negative = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["owner", "asset"], condition=Q(owner__isnull=False), name="one_wallet_per_asset"),
            models.UniqueConstraint(fields=["code", "asset"], condition=Q(kind="system"), name="unique_system_account"),
            models.CheckConstraint(condition=Q(allow_negative=True) | Q(balance__gte=0), name="no_overdraft"),
        ]

    def __str__(self):
        who = self.owner.email if self.owner_id else self.code
        return f"{who} · {self.asset_id}"


class JournalEntry(models.Model):
    TRANSFER, DEPOSIT, WITHDRAWAL, BUY, SELL, ADJUSTMENT = "transfer", "deposit", "withdrawal", "buy", "sell", "adjustment"
    KINDS = [(TRANSFER, "Transfer"), (DEPOSIT, "Deposit"), (WITHDRAWAL, "Withdrawal"), (BUY, "Crypto buy"), (SELL, "Crypto sell"), (ADJUSTMENT, "Adjustment")]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    kind = models.CharField(max_length=20, choices=KINDS)
    description = models.CharField(max_length=200, blank=True)
    initiated_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    # Clients send one per attempt so a retried request can never move money twice.
    idempotency_key = models.CharField(max_length=80, unique=True, null=True, blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name_plural = "journal entries"

    def __str__(self):
        return f"{self.kind} {self.id}"

    @property
    def reference(self) -> str:
        return "KV" + self.id.hex[:12].upper()


class Posting(models.Model):
    entry = models.ForeignKey(JournalEntry, on_delete=models.PROTECT, related_name="postings")
    account = models.ForeignKey(Account, on_delete=models.PROTECT, related_name="postings")
    amount = models.DecimalField(**AMOUNT)  # + credit to the account, - debit
    balance_after = models.DecimalField(**AMOUNT)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [models.CheckConstraint(condition=~Q(amount=0), name="posting_not_zero")]
