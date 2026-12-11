"""Crypto desk: quote a price, then execute that exact price within the quote window."""

from datetime import timedelta
from decimal import ROUND_DOWN, Decimal

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import APIException, NotFound, PermissionDenied, ValidationError

from ledger.models import Asset, JournalEntry
from ledger.services import NGN, Line, post_entry, system_account, wallet

from . import prices
from .models import Quote

DESK = "house:crypto-desk"  # the house's trading book; may go negative (simulated liquidity)


class QuoteExpired(APIException):
    status_code = 409
    default_code = "quote_expired"
    default_detail = "This price has expired. Get a new quote."


def _down(value: Decimal, places: int) -> Decimal:
    return value.quantize(Decimal(1).scaleb(-places), rounding=ROUND_DOWN)


def require_tier(user):
    if user.kyc_tier < settings.CRYPTO_MIN_TIER:
        raise PermissionDenied("Verify your BVN (KYC tier 2) to trade crypto.")


def make_quote(user, *, asset_code: str, side: str, naira: Decimal | None, units: Decimal | None) -> Quote:
    require_tier(user)
    try:
        asset = Asset.objects.get(code=asset_code, kind=Asset.CRYPTO)
    except Asset.DoesNotExist:
        raise NotFound("Unknown asset.")
    market = prices.current()[asset.code].price_ngn
    spread = settings.TRADE_SPREAD
    if side == Quote.BUY:
        if naira is None:
            raise ValidationError({"naira": "Enter how much naira to spend."})
        price = market * (1 + spread)
        naira = _down(naira, 2)
        units = _down(naira / price, asset.decimals)
        if naira > wallet(user, NGN).balance:
            raise ValidationError({"naira": "That's more than your naira balance."})
    else:
        if units is None:
            raise ValidationError({"units": f"Enter how much {asset.code} to sell."})
        price = market * (1 - spread)
        units = _down(units, asset.decimals)
        naira = _down(units * price, 2)
        if units > wallet(user, asset.code).balance:
            raise ValidationError({"units": f"That's more than your {asset.code} balance."})
    if naira < settings.MIN_TRADE_NGN:
        raise ValidationError({"detail": f"The minimum trade is ₦{settings.MIN_TRADE_NGN:,.0f}."})
    if units <= 0:
        raise ValidationError({"detail": "Amount is too small."})
    return Quote.objects.create(
        user=user, asset=asset, side=side, market_price=market, price=_down(price, 2), units=units, naira=naira,
        expires_at=timezone.now() + timedelta(seconds=settings.QUOTE_TTL_SECONDS),
    )


def execute(user, quote_id) -> JournalEntry:
    require_tier(user)
    with transaction.atomic():
        try:
            quote = Quote.objects.select_for_update().select_related("asset").get(pk=quote_id, user=user)
        except Quote.DoesNotExist:
            raise NotFound("Quote not found.")
        if quote.entry_id:  # already executed: return the same trade (safe retry)
            return quote.entry
        if quote.expires_at < timezone.now():
            raise QuoteExpired()
        a = quote.asset.code
        user_ngn, user_coin = wallet(user, NGN), wallet(user, a)
        desk_ngn, desk_coin = system_account(DESK, NGN), system_account(DESK, a)
        if quote.side == Quote.BUY:
            lines = [Line(user_ngn, -quote.naira), Line(desk_ngn, quote.naira),
                     Line(desk_coin, -quote.units), Line(user_coin, quote.units)]
            desc = f"Bought {quote.units.normalize():f} {a}"
        else:
            lines = [Line(user_coin, -quote.units), Line(desk_coin, quote.units),
                     Line(desk_ngn, -quote.naira), Line(user_ngn, quote.naira)]
            desc = f"Sold {quote.units.normalize():f} {a}"
        entry, _ = post_entry(
            kind=JournalEntry.BUY if quote.side == Quote.BUY else JournalEntry.SELL,
            initiated_by=user, idempotency_key=f"quote:{quote.pk}", description=desc,
            lines=lines,
            metadata={"asset": a, "units": str(quote.units), "naira": str(quote.naira),
                      "price": str(quote.price), "market_price": str(quote.market_price),
                      "spread": str(settings.TRADE_SPREAD)},
        )
        quote.entry = entry
        quote.save(update_fields=["entry"])
        return entry
