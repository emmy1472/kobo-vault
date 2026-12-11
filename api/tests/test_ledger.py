from decimal import Decimal

from django.db import IntegrityError, transaction

from ledger import integrity
from ledger.models import Account, JournalEntry, Posting
from ledger.services import (
    InsufficientFunds, Line, UnbalancedEntry, check_digit, is_valid_account_number, new_account_number,
    post_entry, system_account,
)

from .base import BankTestCase


class LedgerTests(BankTestCase):
    def setUp(self):
        super().setUp()
        self.ada = self.make_user(balance="10000")
        self.tunde = self.make_user("tunde@example.com", "Tunde Bakare")
        self.a = Account.objects.get(owner=self.ada, asset_id="NGN")
        self.t = Account.objects.get(owner=self.tunde, asset_id="NGN")

    def test_entry_must_balance(self):
        with self.assertRaises(UnbalancedEntry):
            post_entry(kind="transfer", lines=[Line(self.a, Decimal("-10")), Line(self.t, Decimal("9"))])
        self.assertEqual(self.ngn(self.ada), Decimal("10000"))

    def test_entry_must_balance_per_asset(self):
        btc = Account.objects.get(owner=self.tunde, asset_id="BTC")
        with self.assertRaises(UnbalancedEntry):  # 10 naira out, 10 "BTC" in: sums to zero overall, not per asset
            post_entry(kind="transfer", lines=[Line(self.a, Decimal("-10")), Line(btc, Decimal("10"))])

    def test_overdraft_rolls_back_everything(self):
        before = (Posting.objects.count(), JournalEntry.objects.count())
        with self.assertRaises(InsufficientFunds):
            post_entry(kind="transfer", lines=[Line(self.a, Decimal("-10000.01")), Line(self.t, Decimal("10000.01"))])
        self.assertEqual((Posting.objects.count(), JournalEntry.objects.count()), before)
        self.assertEqual(self.ngn(self.ada), Decimal("10000"))
        self.assertEqual(self.ngn(self.tunde), Decimal("0"))

    def test_same_account_debited_twice_is_checked_cumulatively(self):
        with self.assertRaises(InsufficientFunds):
            post_entry(kind="transfer", lines=[Line(self.a, Decimal("-6000")), Line(self.a, Decimal("-6000")),
                                               Line(self.t, Decimal("12000"))])

    def test_database_refuses_negative_customer_balance(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            Account.objects.filter(pk=self.a.pk).update(balance=Decimal("-1"))

    def test_idempotency_key_moves_money_once(self):
        lines = [Line(self.a, Decimal("-500")), Line(self.t, Decimal("500"))]
        e1, created1 = post_entry(kind="transfer", lines=lines, idempotency_key="k1")
        e2, created2 = post_entry(kind="transfer", lines=lines, idempotency_key="k1")
        self.assertEqual((e1.pk, created1, created2), (e2.pk, True, False))
        self.assertEqual(self.ngn(self.ada), Decimal("9500"))

    def test_balance_after_is_a_running_balance(self):
        post_entry(kind="transfer", lines=[Line(self.a, Decimal("-1000")), Line(self.t, Decimal("1000"))])
        post_entry(kind="transfer", lines=[Line(self.a, Decimal("-250")), Line(self.t, Decimal("250"))])
        afters = list(Posting.objects.filter(account=self.a).order_by("id").values_list("balance_after", flat=True))
        self.assertEqual(afters, [Decimal("10000"), Decimal("9000"), Decimal("8750")])

    def test_system_accounts_may_go_negative(self):
        ext = system_account("external:test", "NGN")
        post_entry(kind="deposit", lines=[Line(ext, Decimal("-50")), Line(self.t, Decimal("50"))])
        ext.refresh_from_db()
        self.assertEqual(ext.balance, Decimal("-50"))

    def test_integrity_check_passes_and_catches_tampering(self):
        post_entry(kind="transfer", lines=[Line(self.a, Decimal("-1000")), Line(self.t, Decimal("1000"))])
        self.assertTrue(integrity.check()["ok"])
        Account.objects.filter(pk=self.t.pk).update(balance=Decimal("999999"))  # edit a balance behind the ledger's back
        report = integrity.check()
        self.assertFalse(report["ok"])
        self.assertIn(self.t.pk, report["mismatched_accounts"])

    def test_integrity_is_exact_for_many_small_crypto_amounts(self):
        """Regression: SQLite sums decimals as floats; three BTC buys once showed as a 'mismatch'."""
        desk = system_account("house:test-desk", "BTC")
        btc = Account.objects.get(owner=self.ada, asset_id="BTC")
        for amt in ("0.00187434", "0.00070287", "0.00015542", "0.00000001", "0.12345678"):
            post_entry(kind="buy", lines=[Line(desk, -Decimal(amt)), Line(btc, Decimal(amt))])
        report = integrity.check()
        self.assertTrue(report["ok"], report)

    def test_account_numbers_carry_a_check_digit(self):
        n = new_account_number()
        self.assertTrue(is_valid_account_number(n))
        wrong = n[:9] + str((int(n[9]) + 1) % 10)
        self.assertFalse(is_valid_account_number(wrong))
        self.assertEqual(check_digit(n[:9]), n[9])
        self.assertFalse(is_valid_account_number("12345"))
        self.assertFalse(is_valid_account_number("abcdefghij"))
