# Kobo Vault

**Naira accounts and crypto wallets on a double-entry ledger.** Send money with a transaction PIN, fund with a card (Paystack test mode), trade BTC/ETH/USDT/SOL at a locked price, and watch a back office prove, from scratch, that the books balance.

[![CI](https://github.com/emmy1472/kobo-vault/actions/workflows/ci.yml/badge.svg)](https://github.com/emmy1472/kobo-vault/actions/workflows/ci.yml)
[![k6](https://github.com/emmy1472/kobo-vault/actions/workflows/k6.yml/badge.svg)](https://github.com/emmy1472/kobo-vault/actions/workflows/k6.yml)
[![ZAP](https://github.com/emmy1472/kobo-vault/actions/workflows/zap.yml/badge.svg)](https://github.com/emmy1472/kobo-vault/actions/workflows/zap.yml)
[![Secret scan](https://github.com/emmy1472/kobo-vault/actions/workflows/gitleaks.yml/badge.svg)](https://github.com/emmy1472/kobo-vault/actions/workflows/gitleaks.yml)

**Live demo:** https://kobo-vault-app.vercel.app · **API docs:** https://kobo-vault-api.vercel.app/api/docs/

| Demo login | Password | What to try |
|---|---|---|
| `ada@demo.kobovault.app` | `KoboDemo2026!` | Tier 2: send money, trade crypto |
| `tunde@demo.kobovault.app` | `KoboDemo2026!` | Tier 1: see KYC limits kick in |
| `ops@demo.kobovault.app` | `KoboDemo2026!` | Staff: back office + ledger integrity |

Transaction PIN for every demo account: **1234**. Or open your own account; it comes with free demo funds. The login page has one-click buttons. Demo data resets daily.

> This is a portfolio project. **No real money moves**: payouts are simulated, card payments use Paystack's test mode, and the server refuses live Paystack keys.

![Home](docs/home.png)

## What it does

- **Accounts.** Sign up and get a 10-digit naira account number (NUBAN-style, with a check digit that catches typos) plus BTC, ETH, USDT and SOL wallets.
- **Transfers** to any Kobo Vault account. The recipient's name is confirmed before you send, and the transfer is approved with a 4-digit PIN.
- **Deposits** by card through **Paystack test mode**: the redirect is verified with Paystack and the webhook is signature-checked. There's also an instant "demo funds" option.
- **Withdrawals** to other Nigerian banks (simulated payout).
- **Crypto desk.** Live naira prices from CoinGecko with 7-day sparklines. You get a quote with a 1% spread that's **held for 30 seconds**, then confirm it with your PIN.
- **KYC tiers**, modelled on CBN tiered accounts:
  - **Tier 1:** ₦50k per transfer, ₦200k a day, ₦300k maximum balance.
  - **Tier 2:** add your BVN to raise the limits and unlock crypto.
  - **Tier 3:** add your NIN and address for the highest limits.
- **Activity and statements.** Filter by type, asset and direction; search; get a receipt for every transaction; export a CSV statement.
- **Back office** for staff. It re-derives every balance from the ledger and shows money in by day, per-asset totals and the latest journal entries.

| Locked-price quote | PIN approval | Back office |
|---|---|---|
| ![Quote](docs/crypto-quote.png) | ![PIN](docs/pin.png) | ![Back office](docs/back-office.png) |

## How the money works

Every movement of value is a **journal entry** made of **postings** that sum to zero for each asset. Nothing edits a balance directly: `ledger.services.post_entry()` is the only code allowed to move money.

```mermaid
flowchart LR
  subgraph "Buy ₦10,000 of BTC (one journal entry)"
    A["Ada · NGN  −10,000"] --- B["Desk · NGN  +10,000"]
    C["Desk · BTC  −0.000155"] --- D["Ada · BTC  +0.000155"]
  end
```

### Guarantees and where they live

| Guarantee | How |
|---|---|
| **Books always balance** | `post_entry` rejects any entry whose postings don't net to zero *per asset*. |
| **No overdrafts, even under concurrency** | Touched accounts are locked with `SELECT … FOR UPDATE` **in primary-key order**, so two transfers over the same accounts can't deadlock. Balances are checked against the locked rows, and a database `CHECK (balance >= 0)` constraint backs it up. |
| **A retried request never pays twice** | The client sends an idempotency key per attempt, namespaced per user and stored with a unique constraint on the journal entry. A replay returns the original receipt. |
| **A quote is honoured exactly once** | The quote row is locked, checked for expiry, executed and linked to its journal entry in one transaction. Executing it again returns the same trade. |
| **PIN brute force is capped** | 5 wrong tries lock the PIN for 15 minutes. The failure is committed *before* the money transaction starts, so a rollback can't erase the attempt. |
| **Card deposits credit once** | Webhook (HMAC-SHA512 verified), redirect verification and retries all go through one idempotent `complete_deposit()`. The paid amount must match the deposit. |
| **Identity numbers aren't stored** | BVN/NIN are kept only as a keyed HMAC (to stop re-use across accounts) plus the last 4 digits. |
| **Provable** | `ledger.integrity.check()` re-derives every balance from its postings and reports any entry or account that disagrees. The back office runs it on every load. |

A bug the integrity check caught during development: SQLite sums decimals as floating point, so comparing balances *inside* SQL flagged correct BTC balances as off by about 1e-20. Comparisons now happen in Python at the ledger's 8-decimal precision, and there's a regression test for it (`test_integrity_is_exact_for_many_small_crypto_amounts`).

## Production readiness

| | Tool | What it proves | Where |
|---|---|---|---|
| **Concurrency** | k6 | A customer with ₦10,000 fires **20 transfers of ₦1,000 at the same instant**: exactly 10 succeed, 10 are refused, the balance ends at exactly ₦0. The same transfer retried 8 times at once moves money **once**. Then the whole ledger is re-derived and must balance. | [`loadtest/`](loadtest), [k6 workflow](.github/workflows/k6.yml) (Postgres, every push) |
| **Load** | k6 | 25 concurrent customers browsing balances, history and prices: p95 under 800 ms, under 1% errors. | [`loadtest/load.js`](loadtest/load.js) |
| **Security** | OWASP ZAP | Weekly and post-deploy scans of the live web app and of every API endpoint from the OpenAPI schema. Latest: **API 123/123 rules pass; web 0 failures**, every accepted warning documented with a reason. Header, XSS and SQL-injection regressions fail the build. | [ZAP workflow](.github/workflows/zap.yml), rules in [`.zap/`](.zap) |
| **Hardening** | headers | Strict CSP with no third-party origins (fonts are self-hosted), HSTS, COOP/COEP isolation, no framing, `no-store` and JSON-only errors on every API response. | [`web/vercel.json`](web/vercel.json), [`api/kobovault/middleware.py`](api/kobovault/middleware.py) |
| **Secrets** | gitleaks | Full git history scanned on every push and weekly; optional pre-commit hook. | [workflow](.github/workflows/gitleaks.yml), [`.gitleaks.toml`](.gitleaks.toml) |
| **Errors** | Sentry | API and web errors with stack traces. **PINs, passwords, BVN/NIN and tokens are scrubbed before anything leaves the server** (tested). | [`api/kobovault/observability.py`](api/kobovault/observability.py), [`web/src/lib/sentry.ts`](web/src/lib/sentry.ts) |
| **Monitoring** | Grafana | Dashboard read straight from the ledger tables: ledger drift (must be 0), money in by day, deposits by status, trades per asset. Runs as a **read-only role that cannot see password/PIN hashes or KYC data**; CI proves both. | [`grafana/`](grafana) |

Run the race test yourself against any deployment:

```bash
k6 run -e BASE_URL=https://kobo-vault-api.vercel.app loadtest/double-spend.js
```

## Stack

| | |
|---|---|
| API | Django 5.2, Django REST Framework, SimpleJWT, drf-spectacular (OpenAPI) |
| Database | PostgreSQL (Supabase) in its own schema; SQLite for local dev and tests |
| Web | React 19, React Router 7, TypeScript, Vite. Installable PWA (vite-plugin-pwa / Workbox: precached app shell, API never cached, update prompt). Radix primitives, Phosphor icons, react-number-format, IBM Plex (self-hosted), native `<dialog>` sheets, hand-built SVG charts |
| Integrations | Paystack (test mode), CoinGecko public prices |
| Hosting | Vercel (Python function + static site), Vercel Cron for the daily demo reset |
| CI | GitHub Actions: Django checks, migration drift check, strict OpenAPI validation, 53 tests, typed web build, k6 on Postgres, ZAP, gitleaks |

## Project layout

```
api/
  ledger/     Asset, Account, JournalEntry, Posting · post_entry() · integrity check · KYC limits
  payments/   transfers, withdrawals, deposits, Paystack client + webhook
  markets/    CoinGecko prices, quotes, trades
  users/      email login, transaction PIN, KYC tiers
  ops/        back-office summary, health, demo seed/reset
  tests/      ledger, payments, Paystack, crypto, KYC, ops
web/src/
  pages/      Home, Send, AddMoney, Withdraw, Crypto, Activity, Receipt, Kyc, Settings, Ops
  components/ PIN pad, receipts, balance + volume charts, layout
```

## Run it locally

```bash
# API (http://127.0.0.1:8000, docs at /api/docs/)
cd api
python -m venv .venv && . .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python manage.py migrate
python manage.py seed_demo                          # assets + the three demo users
python manage.py runserver

# Web (http://localhost:5173, proxies /api to :8000)
cd web
npm install
npm run dev
```

Run the tests with `cd api && python manage.py test tests`.

To try real Paystack test checkouts, put a **test** secret key in `api/.env` (`PAYSTACK_SECRET_KEY=sk_test_...`). Live keys are ignored.

## API at a glance

| | Endpoint |
|---|---|
| Auth | `POST /api/auth/register/` · `POST /api/auth/login/` · `POST /api/auth/refresh/` · `GET /api/me/` |
| PIN | `POST /api/pin/` (set, needs password) · `POST /api/pin/change/` |
| KYC | `GET /api/kyc/` · `POST /api/kyc/tier2/` · `POST /api/kyc/tier3/` |
| Balances | `GET /api/wallets/` · `GET /api/activity/` · `GET /api/activity/export.csv` · `GET /api/transactions/{id}/` |
| Naira | `GET /api/transfers/resolve/?account_number=` · `GET /api/transfers/recent/` · `POST /api/transfers/` · `POST /api/withdrawals/` · `POST /api/deposits/` · `GET /api/deposits/{ref}/` · `POST /api/payments/paystack/webhook/` |
| Crypto | `GET /api/markets/` · `POST /api/markets/quotes/` · `POST /api/markets/trades/` |
| Ops | `GET /api/health/` · `GET /api/ops/summary/` · `GET /api/ops/integrity/` |

Full interactive docs: [/api/docs/](https://kobo-vault-api.vercel.app/api/docs/).

## What's simulated

- **BVN/NIN checks:** any 11 digits pass. A real build would call a verification provider and compare the returned name and date of birth.
- **Bank payouts:** money leaves the ledger to an `external:bank-payouts` account immediately. A real build would hold the funds as pending until the payout provider confirmed.
- **Crypto liquidity:** the house desk account is allowed to go negative, so trades always fill. Prices are real; the coins are not.

---

Built by **Emmanuel Akinmolayan**. This is a rebuild of an earlier crypto-banking API of mine, redone around a proper ledger.
