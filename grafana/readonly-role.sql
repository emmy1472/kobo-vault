-- Read-only login for Grafana. Run once in the Supabase SQL editor (replace the password first).
-- It can read the ledger, but NOT password hashes, PIN hashes or KYC data: users_user is granted
-- column by column, and users_kycprofile is not granted at all.

CREATE ROLE grafana_reader LOGIN PASSWORD 'CHANGE-ME-to-a-long-random-password';

GRANT USAGE ON SCHEMA kobovault TO grafana_reader;
GRANT SELECT ON kobovault.ledger_asset, kobovault.ledger_account, kobovault.ledger_journalentry,
                kobovault.ledger_posting, kobovault.payments_deposit TO grafana_reader;
GRANT SELECT (id, is_staff, is_demo, kyc_tier, date_joined) ON kobovault.users_user TO grafana_reader;

ALTER ROLE grafana_reader SET search_path = kobovault;
ALTER ROLE grafana_reader SET default_transaction_read_only = on;
ALTER ROLE grafana_reader SET statement_timeout = '10s';
