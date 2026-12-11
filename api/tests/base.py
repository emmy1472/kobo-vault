from decimal import Decimal

from django.core.cache import cache
from rest_framework.test import APITestCase

from ledger.models import Account
from ledger.services import open_wallets
from ops.demo import ensure_assets
from payments import services as pay
from users.models import KYCProfile, User
from users.pin import set_pin

PASSWORD = "Str0ng-pass-123"


class BankTestCase(APITestCase):
    def setUp(self):
        cache.clear()  # rate-limit counters
        ensure_assets()

    def make_user(self, email="ada@example.com", name="Adaeze Okafor", tier=2, pin="2468", balance=None) -> User:
        user = User.objects.create_user(email, PASSWORD, full_name=name, kyc_tier=tier)
        KYCProfile.objects.create(user=user)
        open_wallets(user)
        if pin:
            set_pin(user, pin)
        if balance:
            pay.start_deposit(user, amount=Decimal(balance), method="demo")
        return user

    def login(self, user):
        self.client.force_authenticate(user)

    def ngn(self, user) -> Decimal:
        return Account.objects.get(owner=user, asset_id="NGN").balance

    def number(self, user) -> str:
        return Account.objects.get(owner=user, asset_id="NGN").number
