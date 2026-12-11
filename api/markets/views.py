from decimal import Decimal

from django.conf import settings
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from ledger.models import Asset
from ledger.serializers import receipt
from users.pin import verify_pin

from . import prices, services
from .models import Quote


class MarketsView(APIView):
    """Live naira prices (public)."""
    permission_classes = [AllowAny]

    @extend_schema(tags=["crypto"], summary="Live naira prices, spread and 7-day sparklines", responses=OpenApiTypes.OBJECT)
    def get(self, request):
        current = prices.current()
        out = []
        for asset in Asset.objects.filter(kind=Asset.CRYPTO):
            p = current.get(asset.code)
            if not p:
                continue
            out.append({
                "asset": asset.code, "name": asset.name, "decimals": asset.decimals,
                "price": str(p.price_ngn.quantize(Decimal("0.01"))),
                "buy_price": str((p.price_ngn * (1 + settings.TRADE_SPREAD)).quantize(Decimal("0.01"))),
                "sell_price": str((p.price_ngn * (1 - settings.TRADE_SPREAD)).quantize(Decimal("0.01"))),
                "change_24h": p.change_24h, "sparkline": p.sparkline, "source": p.source, "updated_at": p.updated_at,
            })
        return Response({"spread": str(settings.TRADE_SPREAD), "quote_ttl": settings.QUOTE_TTL_SECONDS, "assets": out})


class QuoteIn(serializers.Serializer):
    asset = serializers.CharField(max_length=10)
    side = serializers.ChoiceField(choices=[Quote.BUY, Quote.SELL])
    naira = serializers.DecimalField(max_digits=14, decimal_places=2, required=False, min_value=Decimal("0"))
    units = serializers.DecimalField(max_digits=28, decimal_places=8, required=False, min_value=Decimal("0"))


class TradeIn(serializers.Serializer):
    quote_id = serializers.UUIDField()
    pin = serializers.CharField(write_only=True)


def quote_out(q: Quote) -> dict:
    return {
        "id": str(q.id), "asset": q.asset_id, "side": q.side, "price": str(q.price), "market_price": str(q.market_price.quantize(Decimal("0.01"))),
        "units": str(q.units.normalize()), "naira": str(q.naira), "expires_at": q.expires_at,
        "spread": str(settings.TRADE_SPREAD),
    }


class QuoteView(APIView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "money"

    @extend_schema(tags=["crypto"], request=QuoteIn, summary="Lock a buy/sell price for a short window", responses=OpenApiTypes.OBJECT)
    def post(self, request):
        s = QuoteIn(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        q = services.make_quote(request.user, asset_code=d["asset"].upper(), side=d["side"], naira=d.get("naira"), units=d.get("units"))
        return Response(quote_out(q), status=201)


class TradeView(APIView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "money"

    @extend_schema(tags=["crypto"], request=TradeIn, summary="Execute a quote (PIN required)", responses=OpenApiTypes.OBJECT)
    def post(self, request):
        s = TradeIn(data=request.data)
        s.is_valid(raise_exception=True)
        services.require_tier(request.user)
        verify_pin(request.user, s.validated_data["pin"])
        entry = services.execute(request.user, s.validated_data["quote_id"])
        return Response(receipt(entry, request.user), status=201)
