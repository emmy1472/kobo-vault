"""Vercel entrypoint: the Django WSGI app."""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))  # the folder with manage.py
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "kobovault.settings")

from django.core.wsgi import get_wsgi_application  # noqa: E402

app = get_wsgi_application()
