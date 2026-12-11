"""Demo data: three customers with realistic history, all created through the real services
so the ledger is exactly what normal use would produce."""

from datetime import timedelta
from decimal import Decimal

from django.db import transaction
from django.utils import timezone

from ledger.models import Account, Asset, JournalEntry, Posting
from ledger.services import open_wallets
from markets import services as desk
from payments import services as pay
from payments.models import Deposit
from markets.models import Quote
from users.models import KYCProfile, User, identity_hash
from users.pin import set_pin

PASSWORD = "KoboDemo2026!"
PIN = "1234"
ASSETS = [
    ("NGN", "Nigerian Naira", Asset.FIAT, 2, ""),
    ("BTC", "Bitcoin", Asset.CRYPTO, 8, "bitcoin"),
    ("ETH", "Ethereum", Asset.CRYPTO, 8, "ethereum"),
    ("USDT", "Tether", Asset.CRYPTO, 6, "tether"),
    ("SOL", "Solana", Asset.CRYPTO, 6, "solana"),
]
PEOPLE = {
    "ada": ("ada@demo.kobovault.app", "Adaeze Okafor", 2, False),
    "tunde": ("tunde@demo.kobovault.app", "Tunde Bakare", 1, False),
    "kemi": ("ops@demo.kobovault.app", "Kemi Adeyemi", 3, True),
}


def ensure_assets():
    for i, (code, name, kind, decimals, cg) in enumerate(ASSETS):
        Asset.objects.update_or_create(code=code, defaults={"name": name, "kind": kind, "decimals": decimals, "coingecko_id": cg, "sort": i})


def _user(key) -> User:
    email, name, tier, staff = PEOPLE[key]
    user = User.objects.create_user(email, PASSWORD, full_name=name, kyc_tier=tier, is_staff=staff, is_demo=True,
                                    phone="080" + str(abs(hash(email)) % 10**8).zfill(8))
    kyc = KYCProfile.objects.create(user=user)
    if tier >= 2:
        bvn = "222" + str(abs(hash(email + "b")) % 10**8).zfill(8)
        kyc.bvn_hash, kyc.bvn_last4, kyc.tier2_verified_at = identity_hash(bvn), bvn[-4:], timezone.now()
        kyc.date_of_birth = timezone.localdate().replace(year=1996)
    if tier >= 3:
        nin = "701" + str(abs(hash(email + "n")) % 10**8).zfill(8)
        kyc.nin_hash, kyc.nin_last4, kyc.tier3_verified_at = identity_hash(nin), nin[-4:], timezone.now()
        kyc.address = "14 Admiralty Way, Lekki Phase 1, Lagos"
    kyc.save()
    open_wallets(user)
    set_pin(user, PIN)
    return user


def _backdate(entries: list[JournalEntry], days: int):
    """Spread entries over the past `days` days, keeping their order (balance_after stays true)."""
    now = timezone.now().replace(minute=0, second=0, microsecond=0)
    n = len(entries)
    for i, e in enumerate(entries):
        when = now - timedelta(days=days) + timedelta(hours=int(i * days * 24 / max(n, 1))) + timedelta(minutes=(i * 17) % 60)
        JournalEntry.objects.filter(pk=e.pk).update(created_at=when)
        Posting.objects.filter(entry=e).update(created_at=when)
        Deposit.objects.filter(entry=e).update(created_at=when, completed_at=when)


@transaction.atomic
def seed() -> bool:
    ensure_assets()
    if User.objects.filter(email=PEOPLE["ada"][0]).exists():
        return False
    ada, tunde, kemi = _user("ada"), _user("tunde"), _user("kemi")
    ada_no = Account.objects.get(owner=ada, asset_id="NGN").number
    tunde_no = Account.objects.get(owner=tunde, asset_id="NGN").number
    log: list[JournalEntry] = []

    def fund(u, amount):
        log.append(pay.start_deposit(u, amount=Decimal(amount), method=Deposit.DEMO).entry)

    def send(u, to, amount, note):
        log.append(pay.transfer(u, account_number=to, amount=Decimal(amount), narration=note, idempotency_key=None))

    def buy(u, asset, naira):
        q = desk.make_quote(u, asset_code=asset, side="buy", naira=Decimal(naira), units=None)
        log.append(desk.execute(u, q.pk))

    fund(ada, "300000")
    fund(tunde, "90000")
    fund(kemi, "300000")
    send(ada, tunde_no, "15000", "Lunch at Yaba 🍲")
    buy(ada, "BTC", "120000")
    send(tunde, ada_no, "7500", "Half of the Uber")
    buy(ada, "USDT", "60000")
    fund(ada, "150000")
    send(ada, tunde_no, "40000", "Rent contribution")
    log.append(pay.withdraw(tunde, amount=Decimal("20000"), bank_name="Access Bank", account_number="0123456789",
                            account_name="Tunde Bakare", idempotency_key=None))
    buy(ada, "ETH", "80000")
    send(tunde, ada_no, "3000", "Thanks for the airtime")
    buy(kemi, "SOL", "50000")
    buy(ada, "BTC", "45000")
    send(ada, tunde_no, "12000", "Data subscription")
    _backdate(log, days=13)
    return True


@transaction.atomic
def reset():
    """Wipe all customer data and re-seed (the public demo resets daily)."""
    Quote.objects.all().delete()
    Deposit.objects.all().delete()
    Posting.objects.all().delete()
    JournalEntry.objects.all().delete()
    Account.objects.all().delete()
    KYCProfile.objects.all().delete()
    User.objects.filter(is_superuser=False).delete()
    seed()
