from django.core.management.base import BaseCommand

from markets import prices
from ops import demo


class Command(BaseCommand):
    help = "Create assets and the demo customers (idempotent)."

    def handle(self, *args, **opts):
        demo.ensure_assets()
        prices.refresh(force=True)
        created = demo.seed()
        self.stdout.write(self.style.SUCCESS("Demo data created." if created else "Demo data already present."))
