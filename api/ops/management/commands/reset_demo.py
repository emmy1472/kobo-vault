from django.core.management.base import BaseCommand

from ops import demo


class Command(BaseCommand):
    help = "Wipe all customer data and re-seed the demo."

    def handle(self, *args, **opts):
        demo.reset()
        self.stdout.write(self.style.SUCCESS("Demo reset."))
