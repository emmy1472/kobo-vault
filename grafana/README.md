# Grafana dashboard

1. **Create the read-only role.** In the Supabase SQL editor, run [`readonly-role.sql`](readonly-role.sql)
   after replacing the password. The role can read the ledger, but not password hashes, PIN hashes,
   emails or KYC data. CI checks that on every push ([`validate_queries.py`](validate_queries.py)).
2. **Add the data source.** In Grafana Cloud (free tier), go to Connections → Add new → PostgreSQL:
   - Host: your Supabase **session pooler** host, port `5432`
   - Database: `postgres`
   - User: `grafana_reader.<your-project-ref>` (the pooler needs the project ref after a dot)
   - TLS: `require`
3. **Import the dashboard.** Go to Dashboards → New → Import, upload
   [`kobo-vault-dashboard.json`](kobo-vault-dashboard.json) and pick that data source.

k6 results can go to Grafana Cloud too: add a `K6_CLOUD_TOKEN` repository secret, and the
[k6 workflow](../.github/workflows/k6.yml) streams every run there.
