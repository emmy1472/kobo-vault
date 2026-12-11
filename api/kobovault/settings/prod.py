import os

import dj_database_url

from .base import *  # noqa: F401,F403
from .base import env_list

DEBUG = False
SECRET_KEY = os.environ["SECRET_KEY"]
ALLOWED_HOSTS = env_list("ALLOWED_HOSTS", ".vercel.app")

# Postgres (Supabase session pooler). Tables live in their own schema (see ledger/apps.py).
DATABASES = {"default": dj_database_url.parse(os.environ["DATABASE_URL"].strip(), conn_max_age=0, ssl_require=True)}
# The password can be given on its own so symbols in it never need URL-encoding.
if os.getenv("DB_PASSWORD"):
    DATABASES["default"]["PASSWORD"] = os.environ["DB_PASSWORD"]
DATABASES["default"]["NAME"] = DATABASES["default"].get("NAME") or "postgres"
DB_SCHEMA = os.getenv("DB_SCHEMA", "kobovault")

SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_HSTS_SECONDS = 63072000  # 2 years
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_REFERRER_POLICY = "strict-origin-when-cross-origin"
SECURE_CROSS_ORIGIN_OPENER_POLICY = "same-origin"
X_FRAME_OPTIONS = "DENY"
