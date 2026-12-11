"""Naira crypto prices from CoinGecko's public API, cached in the database.

If CoinGecko is slow or rate-limits us, the last good price is kept; on a brand-new database
with no price yet, a fixed fallback is used and marked as such.
"""

import json
import logging
import urllib.request
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.utils import timezone

from ledger.models import Asset

from .models import AssetPrice

log = logging.getLogger(__name__)

FALLBACK_NGN = {"BTC": "150000000", "ETH": "5200000", "USDT": "1520", "SOL": "240000"}
URL = "https://api.coingecko.com/api/v3/coins/markets?vs_currency=ngn&sparkline=true&ids={ids}"


def _fetch(assets: list[Asset]) -> dict:
    ids = ",".join(a.coingecko_id for a in assets)
    req = urllib.request.Request(URL.format(ids=ids), headers={"Accept": "application/json", "User-Agent": "kobo-vault-demo"})
    with urllib.request.urlopen(req, timeout=8) as res:
        rows = json.loads(res.read())
    return {r["id"]: r for r in rows}


def _thin(series: list, points: int = 42) -> list:
    """7 days of hourly prices -> ~42 points: plenty for a sparkline, small to send."""
    if len(series) <= points:
        return series
    step = len(series) / points
    return [series[int(i * step)] for i in range(points)] + [series[-1]]


def refresh(force: bool = False) -> None:
    crypto = list(Asset.objects.filter(kind=Asset.CRYPTO))
    if not crypto:
        return
    fresh_after = timezone.now() - timedelta(seconds=settings.PRICE_CACHE_SECONDS)
    have = {p.asset_id: p for p in AssetPrice.objects.filter(asset__in=crypto)}
    if not force and len(have) == len(crypto) and all(p.updated_at >= fresh_after for p in have.values()):
        return

    rows = {}
    if not settings.TESTING:
        try:
            rows = _fetch(crypto)
        except Exception as e:  # noqa: BLE001 - any feed failure falls back to cached prices
            log.warning("Price feed failed: %s", e)

    now = timezone.now()
    for asset in crypto:
        row = rows.get(asset.coingecko_id)
        if row and row.get("current_price"):
            AssetPrice.objects.update_or_create(asset=asset, defaults={
                "price_ngn": Decimal(str(row["current_price"])),
                "change_24h": row.get("price_change_percentage_24h"),
                "sparkline": [round(x, 2) for x in _thin((row.get("sparkline_in_7d") or {}).get("price") or [])],
                "source": "coingecko", "updated_at": now,
            })
        elif asset.code not in have:
            AssetPrice.objects.create(asset=asset, price_ngn=Decimal(FALLBACK_NGN.get(asset.code, "1")),
                                      change_24h=0.0, sparkline=[], source="fallback", updated_at=now)


def current() -> dict[str, AssetPrice]:
    refresh()
    return {p.asset_id: p for p in AssetPrice.objects.all()}


def naira_value(asset_code: str, units: Decimal, prices: dict[str, AssetPrice]) -> Decimal:
    if asset_code == "NGN":
        return units.quantize(Decimal("0.01"))
    p = prices.get(asset_code)
    return (units * p.price_ngn).quantize(Decimal("0.01")) if p else Decimal("0")
