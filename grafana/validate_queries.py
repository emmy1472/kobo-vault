"""CI check: every Grafana panel query runs, as the read-only role, against a real Kobo Vault database.

1. Creates grafana_reader from readonly-role.sql (schema swapped to the CI database's).
2. Logs in as grafana_reader and runs each panel's SQL with Grafana's time macro expanded.
3. Proves the role can NOT read password hashes, PIN hashes or KYC data, and can't write.
4. Asserts the "Ledger drift" panel reads 0.

Usage: DATABASE_URL=postgres://admin@host/db python grafana/validate_queries.py [schema]
"""

import json
import os
import re
import sys
from pathlib import Path
from urllib.parse import urlparse, urlunparse

import psycopg

HERE = Path(__file__).parent
SCHEMA = sys.argv[1] if len(sys.argv) > 1 else "public"
ROLE_PASSWORD = "ci-only-password"
admin_url = os.environ["DATABASE_URL"]


def expand_macros(sql: str) -> str:
    return re.sub(r"\$__timeFilter\(([^)]+)\)", r"(\1 BETWEEN now() - interval '30 days' AND now())", sql)


def reader_url() -> str:
    u = urlparse(admin_url)
    return urlunparse(u._replace(netloc=f"grafana_reader:{ROLE_PASSWORD}@{u.hostname}:{u.port or 5432}"))


# 1. Create the role exactly as the docs say, adapted to this database's schema.
setup = (HERE / "readonly-role.sql").read_text(encoding="utf-8")
setup = setup.replace("kobovault.", f"{SCHEMA}.").replace("SCHEMA kobovault", f"SCHEMA {SCHEMA}")
setup = setup.replace("search_path = kobovault", f"search_path = {SCHEMA}")
setup = setup.replace("CHANGE-ME-to-a-long-random-password", ROLE_PASSWORD)
with psycopg.connect(admin_url, autocommit=True) as admin:
    admin.execute("DROP OWNED BY grafana_reader" if admin.execute(
        "SELECT 1 FROM pg_roles WHERE rolname = 'grafana_reader'").fetchone() else "SELECT 1")
    admin.execute("DROP ROLE IF EXISTS grafana_reader")
    for statement in [s for s in re.sub(r"--[^\n]*", "", setup).split(";") if s.strip()]:
        admin.execute(statement)

# 2. Run every panel query as the reader.
dashboard = json.loads((HERE / "kobo-vault-dashboard.json").read_text(encoding="utf-8"))
failures = []
with psycopg.connect(reader_url(), autocommit=True) as reader:
    for panel in dashboard["panels"]:
        for t in panel["targets"]:
            try:
                rows = reader.execute(expand_macros(t["rawSql"])).fetchall()
                print(f"  ok   {panel['title']:<42} {len(rows):>3} row(s)  {rows[0] if rows else ''}")
                if panel["title"] == "Ledger drift" and rows[0][0] != 0:
                    failures.append(f"Ledger drift panel reads {rows[0][0]}, expected 0")
            except Exception as e:  # noqa: BLE001
                failures.append(f"{panel['title']}: {e}")
                print(f"  FAIL {panel['title']}: {e}")

    # 3. What the role must never do.
    for label, sql in [
        ("read password hashes", "SELECT password FROM users_user LIMIT 1"),
        ("read PIN hashes", "SELECT pin_hash FROM users_user LIMIT 1"),
        ("read emails", "SELECT email FROM users_user LIMIT 1"),
        ("read KYC data", "SELECT bvn_last4 FROM users_kycprofile LIMIT 1"),
        ("change balances", "UPDATE ledger_account SET balance = balance WHERE false"),
    ]:
        try:
            reader.execute(sql)
            failures.append(f"grafana_reader was able to {label}!")
            print(f"  FAIL could {label}")
        except psycopg.Error:
            print(f"  ok   cannot {label}")

if failures:
    sys.exit("Grafana checks failed:\n  " + "\n  ".join(failures))
print(f"All {len(dashboard['panels'])} panel queries pass as the read-only role.")
