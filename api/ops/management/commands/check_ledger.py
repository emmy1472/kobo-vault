from django.core.management.base import BaseCommand, CommandError

from ledger import integrity


class Command(BaseCommand):
    help = "Re-derive every balance from the ledger's postings; exit non-zero if anything disagrees."

    def handle(self, *args, **options):
        r = integrity.check()
        for a in r["assets"]:
            self.stdout.write(f"  {a['asset']:<5} customers {a['customer_balances']:>20}  system {a['system_balances']:>21}  net {a['net']}")
        summary = f"{r['postings_checked']} postings across {r['accounts_checked']} accounts"
        if not r["ok"]:
            raise CommandError(f"LEDGER DRIFT in {summary}: unbalanced entries {r['unbalanced_entries']}, "
                               f"mismatched accounts {r['mismatched_accounts']}")
        self.stdout.write(self.style.SUCCESS(f"Books balance: {summary}."))
