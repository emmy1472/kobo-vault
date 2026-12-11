from django.contrib import admin
from django.urls import path
from django.views.generic import RedirectView
from drf_spectacular.views import SpectacularAPIView, SpectacularRedocView, SpectacularSwaggerView
from rest_framework_simplejwt.views import TokenRefreshView

from ledger import views as ledger
from markets import views as markets
from ops import views as ops
from payments import views as payments
from users import views as users

urlpatterns = [
    path("", RedirectView.as_view(url="/api/docs/", permanent=False)),
    path("backoffice/", admin.site.urls),
    # auth & profile
    path("api/auth/register/", users.RegisterView.as_view()),
    path("api/auth/login/", users.LoginView.as_view()),
    path("api/auth/refresh/", TokenRefreshView.as_view()),
    path("api/me/", users.MeView.as_view()),
    path("api/pin/", users.SetPinView.as_view()),
    path("api/pin/change/", users.ChangePinView.as_view()),
    path("api/kyc/", users.KYCView.as_view()),
    path("api/kyc/tier2/", users.Tier2View.as_view()),
    path("api/kyc/tier3/", users.Tier3View.as_view()),
    # balances & history
    path("api/wallets/", ledger.WalletsView.as_view()),
    path("api/activity/", ledger.ActivityView.as_view()),
    path("api/activity/export.csv", ledger.ActivityExportView.as_view()),
    path("api/transactions/<uuid:entry_id>/", ledger.EntryView.as_view()),
    # naira money movement
    path("api/payments/config/", payments.PaymentsConfigView.as_view()),
    path("api/transfers/resolve/", payments.ResolveView.as_view()),
    path("api/transfers/recent/", payments.RecentPayeesView.as_view()),
    path("api/transfers/", payments.TransferView.as_view()),
    path("api/withdrawals/", payments.WithdrawView.as_view()),
    path("api/deposits/", payments.DepositView.as_view()),
    path("api/deposits/<str:reference>/", payments.DepositDetailView.as_view()),
    path("api/payments/paystack/webhook/", payments.PaystackWebhookView.as_view()),
    # crypto desk
    path("api/markets/", markets.MarketsView.as_view()),
    path("api/markets/quotes/", markets.QuoteView.as_view()),
    path("api/markets/trades/", markets.TradeView.as_view()),
    # operations
    path("api/health/", ops.HealthView.as_view()),
    path("api/ops/summary/", ops.SummaryView.as_view()),
    path("api/ops/integrity/", ops.IntegrityView.as_view()),
    path("api/ops/sentry-test/", ops.SentryTestView.as_view()),
    path("api/cron/reset-demo/", ops.ResetDemoView.as_view()),
    # docs
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger-ui"),
    path("api/docs/redoc/", SpectacularRedocView.as_view(url_name="schema"), name="redoc"),
]

handler404 = "kobovault.middleware.json_not_found"
handler500 = "kobovault.middleware.json_server_error"
