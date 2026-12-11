import uuid

from django.conf import settings
from django.db import models

from ledger.models import AMOUNT, Asset, JournalEntry


class AssetPrice(models.Model):
    """Latest naira price of a crypto asset (cached from CoinGecko)."""

    asset = models.OneToOneField(Asset, primary_key=True, on_delete=models.CASCADE, related_name="price")
    price_ngn = models.DecimalField(**AMOUNT)
    change_24h = models.FloatField(null=True, blank=True)  # percent
    sparkline = models.JSONField(default=list, blank=True)  # 7 days of prices, oldest first
    source = models.CharField(max_length=20, default="coingecko")
    updated_at = models.DateTimeField()


class Quote(models.Model):
    """A price promise: honoured for QUOTE_TTL_SECONDS, usable once, only by its owner."""

    BUY, SELL = "buy", "sell"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="quotes")
    asset = models.ForeignKey(Asset, on_delete=models.PROTECT)
    side = models.CharField(max_length=4, choices=[(BUY, "Buy"), (SELL, "Sell")])
    market_price = models.DecimalField(**AMOUNT)
    price = models.DecimalField(**AMOUNT)  # market price with the spread applied
    units = models.DecimalField(**AMOUNT)
    naira = models.DecimalField(**AMOUNT)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    entry = models.OneToOneField(JournalEntry, null=True, blank=True, on_delete=models.PROTECT, related_name="quote")
