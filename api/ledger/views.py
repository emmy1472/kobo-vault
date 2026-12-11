import csv
from decimal import Decimal

from django.http import HttpResponse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework.exceptions import NotFound
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from markets import prices

from .models import Account, JournalEntry, Posting
from .serializers import activity_item, receipt


class WalletsView(APIView):
    @extend_schema(tags=["wallets"], summary="Balances per asset with naira value", responses=OpenApiTypes.OBJECT)
    def get(self, request):
        current = prices.current()
        wallets, total = [], Decimal("0")
        for acc in Account.objects.filter(owner=request.user).select_related("asset").order_by("asset__sort"):
            value = prices.naira_value(acc.asset_id, acc.balance, current)
            total += value
            p = current.get(acc.asset_id)
            wallets.append({
                "asset": acc.asset_id, "name": acc.asset.name, "kind": acc.asset.kind, "decimals": acc.asset.decimals,
                "balance": acc.asset.fmt(acc.balance), "value_ngn": str(value),
                "account_number": acc.number, "change_24h": p.change_24h if p else None,
            })
        return Response({"total_value_ngn": str(total), "wallets": wallets})


def user_postings(request):
    qs = Posting.objects.filter(account__owner=request.user).select_related("entry", "account__asset")
    p = request.query_params
    if p.get("asset"):
        qs = qs.filter(account__asset_id=p["asset"].upper())
    if p.get("kind"):
        qs = qs.filter(entry__kind=p["kind"])
    if p.get("direction") == "in":
        qs = qs.filter(amount__gt=0)
    elif p.get("direction") == "out":
        qs = qs.filter(amount__lt=0)
    if p.get("q"):
        qs = qs.filter(entry__description__icontains=p["q"])
    return qs


class Page(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100


class ActivityView(APIView):
    @extend_schema(tags=["wallets"], summary="Paginated activity (filters: asset, kind, direction=in|out, q)", responses=OpenApiTypes.OBJECT)
    def get(self, request):
        pager = Page()
        page = pager.paginate_queryset(user_postings(request), request, view=self)
        return pager.get_paginated_response([activity_item(p) for p in page])


class ActivityExportView(APIView):
    """Account statement as CSV."""

    @extend_schema(tags=["wallets"], summary="Statement as CSV (same filters)", responses=OpenApiTypes.STR)
    def get(self, request):
        res = HttpResponse(content_type="text/csv")
        res["Content-Disposition"] = 'attachment; filename="kobo-vault-statement.csv"'
        w = csv.writer(res)
        w.writerow(["Date", "Reference", "Type", "Asset", "Amount", "Balance after", "Counterparty", "Description"])
        for p in user_postings(request)[:5000]:
            item = activity_item(p)
            w.writerow([p.created_at.strftime("%Y-%m-%d %H:%M"), item["reference"], p.entry.get_kind_display(), item["asset"],
                        item["amount"], item["balance_after"], item["counterparty"], item["description"]])
        return res


class EntryView(APIView):
    @extend_schema(tags=["wallets"], summary="Receipt for one transaction", responses=OpenApiTypes.OBJECT)
    def get(self, request, entry_id):
        entry = JournalEntry.objects.filter(pk=entry_id, postings__account__owner=request.user).distinct().first()
        if not entry:
            raise NotFound("Transaction not found.")
        return Response(receipt(entry, request.user))
