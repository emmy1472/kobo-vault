from datetime import timedelta
from decimal import Decimal

from django.test import override_settings
from django.utils import timezone

from ledger import integrity
from ledger.models import Account
from markets.models import Quote
from ops import demo

from .base import BankTestCase


class TradeTests(BankTestCase):
    def setUp(self):
        super().setUp()
        self.ada = self.make_user(balance="200000")
        self.login(self.ada)

    def quote(self, **body):
        return self.client.post("/api/markets/quotes/", {"asset": "BTC", "side": "buy", **body}, format="json")

    def test_markets_are_public(self):
        self.client.force_authenticate(None)
        res = self.client.get("/api/markets/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual([a["asset"] for a in res.data["assets"]], ["BTC", "ETH", "USDT", "SOL"])

    def test_buy_at_quoted_price(self):
        q = self.quote(naira="50000").data
        self.assertGreater(Decimal(q["price"]), Decimal(q["market_price"]))  # spread is charged on buys
        res = self.client.post("/api/markets/trades/", {"quote_id": q["id"], "pin": "2468"}, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(self.ngn(self.ada), Decimal("150000"))
        btc = Account.objects.get(owner=self.ada, asset_id="BTC").balance
        self.assertEqual(btc, Decimal(q["units"]))
        self.assertTrue(integrity.check()["ok"])

    def test_sell_round_trip_costs_the_spread(self):
        q = self.quote(naira="50000").data
        self.client.post("/api/markets/trades/", {"quote_id": q["id"], "pin": "2468"}, format="json")
        s = self.quote(side="sell", units=q["units"]).data
        self.client.post("/api/markets/trades/", {"quote_id": s["id"], "pin": "2468"}, format="json")
        self.assertEqual(Account.objects.get(owner=self.ada, asset_id="BTC").balance, 0)
        back = self.ngn(self.ada) - Decimal("150000")
        self.assertTrue(Decimal("48000") < back < Decimal("50000"))

    def test_quote_can_only_be_used_once(self):
        q = self.quote(naira="10000").data
        r1 = self.client.post("/api/markets/trades/", {"quote_id": q["id"], "pin": "2468"}, format="json")
        r2 = self.client.post("/api/markets/trades/", {"quote_id": q["id"], "pin": "2468"}, format="json")
        self.assertEqual(r1.data["id"], r2.data["id"])
        self.assertEqual(self.ngn(self.ada), Decimal("190000"))

    def test_expired_quote_is_refused(self):
        q = self.quote(naira="10000").data
        Quote.objects.filter(pk=q["id"]).update(expires_at=timezone.now() - timedelta(seconds=1))
        res = self.client.post("/api/markets/trades/", {"quote_id": q["id"], "pin": "2468"}, format="json")
        self.assertEqual(res.status_code, 409)
        self.assertEqual(self.ngn(self.ada), Decimal("200000"))

    def test_someone_elses_quote_is_not_found(self):
        q = self.quote(naira="10000").data
        other = self.make_user("o@example.com", "Ola Ade", balance="50000")
        self.login(other)
        res = self.client.post("/api/markets/trades/", {"quote_id": q["id"], "pin": "2468"}, format="json")
        self.assertEqual(res.status_code, 404)

    def test_minimum_and_balance_checks(self):
        self.assertEqual(self.quote(naira="500").status_code, 400)
        self.assertEqual(self.quote(naira="200000.01").status_code, 400)
        self.assertEqual(self.quote(side="sell", units="1").status_code, 400)

    def test_tier1_cannot_trade(self):
        newbie = self.make_user("n@example.com", "Ngozi Obi", tier=1, balance="20000")
        self.login(newbie)
        self.assertEqual(self.quote(naira="5000").status_code, 403)


class KYCTests(BankTestCase):
    def setUp(self):
        super().setUp()
        self.user = self.make_user(tier=1)
        self.login(self.user)

    def test_tier2_stores_only_last4_and_hash(self):
        res = self.client.post("/api/kyc/tier2/", {"bvn": "22212345678", "date_of_birth": "1995-04-12"}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["tier"], 2)
        kyc = self.user.kyc
        kyc.refresh_from_db()
        self.assertEqual(kyc.bvn_last4, "5678")
        self.assertNotIn("22212345678", kyc.bvn_hash)
        self.assertEqual(len(kyc.bvn_hash), 64)

    def test_bvn_cannot_be_reused(self):
        self.client.post("/api/kyc/tier2/", {"bvn": "22212345678", "date_of_birth": "1995-04-12"}, format="json")
        other = self.make_user("b@example.com", "Bola Ige", tier=1)
        self.login(other)
        res = self.client.post("/api/kyc/tier2/", {"bvn": "22212345678", "date_of_birth": "1990-01-01"}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_underage_is_refused(self):
        dob = (timezone.localdate() - timedelta(days=365 * 16)).isoformat()
        res = self.client.post("/api/kyc/tier2/", {"bvn": "22212345678", "date_of_birth": dob}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_tier3_needs_tier2(self):
        res = self.client.post("/api/kyc/tier3/", {"nin": "70112345678", "address": "1 Marina Road, Lagos Island"}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_pin_set_requires_password(self):
        res = self.client.post("/api/pin/", {"password": "nope", "pin": "8642"}, format="json")
        self.assertEqual(res.status_code, 400)
        res = self.client.post("/api/pin/", {"password": "Str0ng-pass-123", "pin": "86a2"}, format="json")
        self.assertEqual(res.status_code, 400)


class OpsTests(BankTestCase):
    def test_demo_seed_balances_and_staff_summary(self):
        self.assertTrue(demo.seed())
        self.assertFalse(demo.seed())  # idempotent
        self.assertTrue(integrity.check()["ok"])
        from users.models import User
        kemi = User.objects.get(email="ops@demo.kobovault.app")
        self.login(kemi)
        res = self.client.get("/api/ops/summary/")
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.data["integrity"]["ok"])
        ada = User.objects.get(email="ada@demo.kobovault.app")
        self.login(ada)
        self.assertEqual(self.client.get("/api/ops/summary/").status_code, 403)

    @override_settings(CRON_SECRET="s3cret")
    def test_reset_requires_cron_secret(self):
        demo.seed()
        self.assertEqual(self.client.get("/api/cron/reset-demo/").status_code, 403)
        res = self.client.get("/api/cron/reset-demo/", HTTP_AUTHORIZATION="Bearer s3cret")
        self.assertEqual(res.status_code, 200)
        self.assertTrue(integrity.check()["ok"])
