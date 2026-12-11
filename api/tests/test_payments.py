import hashlib
import hmac
import json
from decimal import Decimal
from unittest import mock

from django.test import override_settings

from ledger.models import JournalEntry
from payments.models import Deposit
from users.models import User

from .base import PASSWORD, BankTestCase

TEST_KEY = "sk_test_kobovault_unit_tests"


class AuthTests(BankTestCase):
    def test_register_opens_wallets_and_logs_in(self):
        res = self.client.post("/api/auth/register/", {
            "full_name": "Chioma Eze", "email": "Chioma@Example.com", "password": "a-Good-pass-42",
        }, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertIn("access", res.data)
        user = User.objects.get(email="chioma@example.com")
        self.assertEqual(user.accounts.count(), 5)
        self.assertEqual(len(res.data["user"]["account_number"]), 10)
        self.assertEqual(user.kyc_tier, 1)

    def test_login_returns_user(self):
        self.make_user()
        res = self.client.post("/api/auth/login/", {"email": "ADA@example.com", "password": PASSWORD}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["user"]["full_name"], "Adaeze Okafor")

    def test_money_endpoints_need_auth(self):
        self.assertEqual(self.client.get("/api/wallets/").status_code, 401)
        self.assertEqual(self.client.post("/api/transfers/", {}).status_code, 401)


class TransferTests(BankTestCase):
    def setUp(self):
        super().setUp()
        self.ada = self.make_user(balance="100000")
        self.tunde = self.make_user("tunde@example.com", "Tunde Bakare", tier=1)
        self.login(self.ada)

    def send(self, amount="2500", pin="2468", **extra):
        body = {"account_number": self.number(self.tunde), "amount": amount, "pin": pin, "narration": "Lunch", **extra}
        return self.client.post("/api/transfers/", body, format="json")

    def test_resolve_shows_short_name_only(self):
        res = self.client.get("/api/transfers/resolve/", {"account_number": self.number(self.tunde)})
        self.assertEqual(res.data["name"], "Tunde B.")

    def test_resolve_rejects_mistyped_number(self):
        n = self.number(self.tunde)
        res = self.client.get("/api/transfers/resolve/", {"account_number": n[:9] + str((int(n[9]) + 1) % 10)})
        self.assertEqual(res.status_code, 400)

    def test_transfer_moves_money_and_returns_receipt(self):
        res = self.send()
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(self.ngn(self.ada), Decimal("97500"))
        self.assertEqual(self.ngn(self.tunde), Decimal("2500"))
        self.assertEqual(res.data["lines"][0]["amount"], "-2500.00")
        self.assertEqual(res.data["lines"][0]["counterparty"], "Tunde B.")
        self.assertTrue(res.data["reference"].startswith("KV"))

    def test_recent_payees(self):
        self.send()
        res = self.client.get("/api/transfers/recent/")
        self.assertEqual(res.data, [{"name": "Tunde B.", "account_number": self.number(self.tunde)}])

    def test_retried_request_with_same_key_sends_once(self):
        r1 = self.send(idempotency_key="abc-123")
        r2 = self.send(idempotency_key="abc-123")
        self.assertEqual(r1.data["id"], r2.data["id"])
        self.assertEqual(self.ngn(self.tunde), Decimal("2500"))

    def test_same_key_from_another_user_is_independent(self):
        self.send(idempotency_key="shared")
        self.tunde.kyc_tier = 2
        self.tunde.save()
        from users.pin import set_pin
        set_pin(self.tunde, "1357")
        self.login(self.tunde)
        res = self.client.post("/api/transfers/", {"account_number": self.number(self.ada), "amount": "1000", "pin": "1357",
                                                   "idempotency_key": "shared"}, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(JournalEntry.objects.filter(kind="transfer").count(), 2)

    def test_insufficient_funds(self):
        res = self.send(amount="100000.01")
        self.assertEqual(res.status_code, 422)
        self.assertEqual(self.ngn(self.ada), Decimal("100000"))

    def test_cannot_send_to_self(self):
        res = self.client.post("/api/transfers/", {"account_number": self.number(self.ada), "amount": "500", "pin": "2468"}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_wrong_pin_counts_down_then_locks(self):
        for left in (4, 3, 2, 1):
            res = self.send(pin="0000")
            self.assertEqual(res.status_code, 400)
            self.assertIn(f"{left} attempt", str(res.data))
        res = self.send(pin="0000")
        self.assertEqual(res.status_code, 423)
        res = self.send(pin="2468")  # even the right PIN is refused while locked
        self.assertEqual(res.status_code, 423)
        self.assertEqual(self.ngn(self.ada), Decimal("100000"))

    def test_failed_pin_attempt_survives_a_failed_transfer(self):
        self.send(pin="9999")
        self.ada.refresh_from_db()
        self.assertEqual(self.ada.pin_failed_attempts, 1)

    def test_tier1_single_transaction_limit(self):
        tunde = self.tunde
        self.login(self.ada)
        self.send(amount="60000")
        from users.pin import set_pin
        set_pin(tunde, "1357")
        self.login(tunde)
        res = self.client.post("/api/transfers/", {"account_number": self.number(self.ada), "amount": "50000.01", "pin": "1357"}, format="json")
        self.assertEqual(res.status_code, 400)
        self.assertIn("per transaction", str(res.data))

    @override_settings(KYC_LIMITS={1: {"single": Decimal("50000"), "daily": Decimal("60000"), "max_balance": None},
                                   2: {"single": Decimal("500000"), "daily": Decimal("6000"), "max_balance": None},
                                   3: {"single": Decimal("5000000"), "daily": Decimal("20000000"), "max_balance": None}})
    def test_daily_limit_counts_earlier_transfers(self):
        self.assertEqual(self.send(amount="4000").status_code, 201)
        res = self.send(amount="2500")
        self.assertEqual(res.status_code, 400)
        self.assertIn("2,000.00 more today", str(res.data))

    def test_tier1_balance_cap_protects_recipient(self):
        self.ada.kyc_tier = 3
        self.ada.save()
        self.client.post("/api/deposits/", {"amount": "400000", "method": "demo"}, format="json")
        res = self.send(amount="300000.01")
        self.assertEqual(res.status_code, 400)
        self.assertIn("recipient", str(res.data))

    def test_withdrawal(self):
        res = self.client.post("/api/withdrawals/", {"amount": "5000", "bank_name": "Access Bank", "account_number": "0123456789",
                                                     "account_name": "Adaeze Okafor", "pin": "2468"}, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(self.ngn(self.ada), Decimal("95000"))

    def test_activity_and_statement(self):
        self.send()
        res = self.client.get("/api/activity/")
        self.assertEqual(res.data["count"], 2)  # demo deposit + transfer
        self.assertEqual(res.data["results"][0]["kind"], "transfer")
        csv = self.client.get("/api/activity/export.csv")
        self.assertEqual(csv.status_code, 200)
        self.assertIn(b"Tunde B.", csv.content)

    def test_cannot_read_someone_elses_receipt(self):
        entry = self.send().data["id"]
        stranger = self.make_user("x@example.com", "Xavier Udo")
        self.login(stranger)
        self.assertEqual(self.client.get(f"/api/transactions/{entry}/").status_code, 404)


@override_settings(PAYSTACK_SECRET_KEY=TEST_KEY)
class PaystackTests(BankTestCase):
    def setUp(self):
        super().setUp()
        self.ada = self.make_user()
        self.login(self.ada)

    def start(self, amount="15000"):
        with mock.patch("payments.paystack.initialize", return_value={"authorization_url": "https://checkout.paystack.com/x"}) as init:
            res = self.client.post("/api/deposits/", {"amount": amount, "method": "paystack"}, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(init.call_args.kwargs["amount_kobo"], int(Decimal(amount) * 100))
        return res.data["reference"]

    def webhook(self, ref, amount_kobo, key=TEST_KEY):
        body = json.dumps({"event": "charge.success", "data": {"reference": ref, "amount": amount_kobo}}).encode()
        sig = hmac.new(key.encode(), body, hashlib.sha512).hexdigest()
        return self.client.generic("POST", "/api/payments/paystack/webhook/", body, content_type="application/json",
                                   HTTP_X_PAYSTACK_SIGNATURE=sig)

    def test_deposit_is_pending_until_paystack_confirms(self):
        ref = self.start()
        self.assertEqual(self.ngn(self.ada), 0)
        self.assertEqual(self.webhook(ref, 1500000).status_code, 200)
        self.assertEqual(self.ngn(self.ada), Decimal("15000"))
        self.assertEqual(Deposit.objects.get(reference=ref).status, "success")

    def test_webhook_replay_credits_once(self):
        ref = self.start()
        self.webhook(ref, 1500000)
        self.webhook(ref, 1500000)
        self.assertEqual(self.ngn(self.ada), Decimal("15000"))

    def test_forged_webhook_is_rejected(self):
        ref = self.start()
        res = self.webhook(ref, 1500000, key="sk_test_attacker")
        self.assertEqual(res.status_code, 401)
        self.assertEqual(self.ngn(self.ada), 0)

    def test_amount_mismatch_fails_the_deposit(self):
        ref = self.start()
        self.webhook(ref, 100)
        self.assertEqual(self.ngn(self.ada), 0)
        self.assertEqual(Deposit.objects.get(reference=ref).status, "failed")

    def test_verify_endpoint_credits_after_redirect(self):
        ref = self.start()
        with mock.patch("payments.paystack.verify", return_value={"status": "success", "amount": 1500000}):
            res = self.client.get(f"/api/deposits/{ref}/")
        self.assertEqual(res.data["status"], "success")
        self.assertEqual(self.ngn(self.ada), Decimal("15000"))

    @override_settings(PAYSTACK_SECRET_KEY="sk_live_should_never_be_used")
    def test_live_keys_are_refused(self):
        res = self.client.post("/api/deposits/", {"amount": "1000", "method": "paystack"}, format="json")
        self.assertEqual(res.status_code, 400)
