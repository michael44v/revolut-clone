# API Endpoints

Backend: procedural PHP 8.2 + MySQLi, entry point `backend/index.php`.
Base URL is `EXPO_PUBLIC_API_URL` or `https://bluevult.com/revolut_api/backend/api/v1`.
Every response uses the envelope:

```json
{ "success": true, "message": "…", "data": { } }
```

Authentication is `Authorization: Bearer <JWT>` from `POST /auth/login`.

Routing note: `index.php` strips the directory the API is served from and any
legacy `.php` suffix, so both `/api/v1/cards` and `/revolut_api/backend/api/v1/cards`
(or `…/cards.php`) reach `api/v1/cards/index.php`.

## Implemented

| Method | Path | Auth | Handler |
| --- | --- | --- | --- |
| POST | `/auth/register` | – | `api/v1/auth/register.php` |
| POST | `/auth/login` | – | `api/v1/auth/login.php` |
| POST | `/auth/logout` | Bearer | `api/v1/auth/logout.php` |
| GET | `/auth/me` | Bearer | `api/v1/auth/me.php` |
| GET | `/users/profile` | Bearer | `api/v1/users/profile.php` |
| POST | `/users/update_profile` | Bearer | `api/v1/users/update_profile.php` |
| POST | `/users/update_avatar` | Bearer | `api/v1/users/update_avatar.php` |
| GET | `/wallets` | Bearer | `api/v1/wallets/index.php` |
| POST | `/wallets` | Bearer | `api/v1/wallets/index.php` (simulated deposit) |
| GET | `/wallets/details?currency=USD` | Bearer | `api/v1/wallets/details.php` |
| GET | `/wallets/transactions` | Bearer | `api/v1/wallets/transactions.php` |
| GET | `/transactions?limit&category&search` | Bearer | `api/v1/transactions/index.php` |
| GET | `/transactions/details?id=` | Bearer | `api/v1/transactions/details.php` |
| POST | `/transfers/send` | Bearer | `api/v1/transfers/send.php` |
| POST | `/transfers/request` | Bearer | `api/v1/transfers/request.php` |
| GET | `/transfers/history` | Bearer | `api/v1/transfers/history.php` |
| GET | `/contacts?limit=8` | Bearer | `api/v1/contacts/index.php` **(new)** |
| GET | `/exchange/rates` | – | `api/v1/exchange/rates.php` |
| POST | `/exchange/convert` | Bearer | `api/v1/exchange/convert.php` |
| GET | `/crypto` | Bearer | `api/v1/crypto/index.php` **(new)** |
| POST | `/crypto/convert` | Bearer | `api/v1/crypto/convert.php` **(new)** |
| GET | `/cards` | Bearer | `api/v1/cards/index.php` |
| GET | `/cards/details?id=` | Bearer | `api/v1/cards/details.php` |
| POST | `/cards/update_status` | Bearer | `api/v1/cards/update_status.php` |
| GET | `/analytics/dashboard` | Bearer | `api/v1/analytics/dashboard.php` |
| GET | `/notifications?limit=` | Bearer | `api/v1/notifications/index.php` |
| POST | `/notifications/mark_read` | Bearer | `api/v1/notifications/mark_read.php` |
| POST | `/notifications/mark_all_read` | Bearer | `api/v1/notifications/mark_all_read.php` |
| GET | `/dashboard` | Bearer | `api/v1/dashboard/index.php` |
| GET | `/api/v1` | – | health payload from `index.php` |

### New endpoint contracts

```jsonc
// GET /contacts?limit=8
{
  "contacts": [
    {
      "id": "sarahj",              // revtag, else slug of the name
      "name": "Sarah Jenkins",
      "revtag": "@sarahj",          // null when the payer is not registered
      "avatar": "https://…",        // null when unregistered
      "initials": "SJ",
      "isRegistered": true,
      "transactionCount": 3,
      "lastInteraction": "2026-12-02T10:00:00+00:00"
    }
  ],
  "totalCount": 1
}
```

```jsonc
// GET /crypto
{
  "holdings": [
    { "asset": "BTC", "name": "Bitcoin", "units": 500000, "amount": 0.005, "rateUsd": 94250, "usdValue": 471.25 }
  ],
  "totalUsdValue": 471.25,
  "rates": { "USD": 1, "GBP": 1.2915, "EUR": 1.0824 },
  "fiatCurrencies": ["USD", "GBP", "EUR"]
}
```

```jsonc
// POST /crypto/convert
// Body: { "asset": "BTC", "amount": 0.005, "toCurrency": "USD",
//         "recipient": "@sarahj", "reference": "Cashing out" }
{
  "conversion": {
    "asset": "BTC", "assetAmount": 0.005, "units": 500000,
    "rateUsd": 94250, "usdValue": 471.25,
    "toCurrency": "USD", "cashAmount": 471.25, "cashMinor": 47125, "symbol": "$"
  },
  "wallet": { "currency": "USD", "balance": 5721.25 },
  "transaction_uid": "tx_…",
  "transfer": { "transaction_uid": "tx_…", "wallet": { } }   // only when a recipient is given
}
```

`amount` is in asset units (coins), not fiat. Holdings are stored in 1e-8 units,
so 0.005 BTC is `500000` units.

## Missing (not implemented yet)

| Method | Path | Why it is needed |
| --- | --- | --- |
| POST | `/auth/refresh` | Refresh tokens are issued by login but never consumed; sessions die after 24h |
| POST | `/auth/password` | Change password |
| POST | `/users/close` | Delete / close account |
| GET | `/users/search?q=` | Resolve a revtag/email before sending |
| POST | `/users/kyc` | Submit KYC documents; `kyc_status` currently hardcoded to `verified` |
| POST | `/wallets/withdraw` | No withdrawal flow exists at all |
| POST | `/deposit_requests` | Create a pending deposit for admin approval (today `POST /wallets` credits instantly) |
| GET | `/deposit_requests` | List own deposit requests |
| GET | `/admin/deposit_requests?status=pending` | Manual admin queue |
| POST | `/admin/deposit_requests/decide` | Approve (post `wallet_deposit`) or reject with a reason |
| GET | `/admin/users` | Browse users, KYC and balances |
| GET | `/admin/ledger` | Audit ledger; no admin/audit surface exists |
| POST | `/cards` | Create a virtual card; registration creates none |
| DELETE | `/cards` | Remove a card |
| GET | `/cards/transactions` | Card-level spend history |
| GET | `/transfers/requests` | Inbox of incoming `transfer_requests` |
| POST | `/transfers/requests/decide` | Accept / reject a payment request |
| GET | `/savings/pockets` | Savings pockets are hardcoded in `savingsService` |
| POST | `/savings/pockets` | Create/update a savings pocket |

## Migrations

New schema lives in `backend/database/migrations/2026_12_02_contacts_crypto.sql`
(idempotent — safe to re-run):

1. creates `crypto_holdings` (`units` BIGINT, unique per user + asset)
2. inserts `BTC/USD` and `ETH/USD` exchange rates
3. adds `transactions.idx_transactions_counterparty` for recent contacts
4. seeds demo holdings and starter holdings for existing non-demo users

```bash
mysql --default-character-set=utf8mb4 -u fintech_user -p fintech_db \
  < backend/database/migrations/2026_12_02_contacts_crypto.sql
```

`backend/database/schema.sql` and `backend/database/seed.sql` already include the
same table, rates and demo holdings for fresh installs.

After deploying the backend, the app's Cards, Home and Analytics tabs read live
data. `GET /analytics/dashboard` now returns `computedFromLedger: true`; when an
older server response lacks it, the client computes the same figures from the real
transaction ledger instead of showing sample numbers.

## Crypto deposits (fixed addresses, admin approval)

Every user sends to the same addresses, stored in `app_config`
(`CRYPTO_DEPOSIT_ADDRESS_BTC`, `_ETH`, `_USDT`) and seeded by
`2026_12_26_crypto_deposits.sql`. A user submits the amount in USD and the
transaction hash; nothing is credited until an admin approves.

| Method | Route | Who | Body |
| --- | --- | --- | --- |
| GET | `/crypto/deposit/info` | user | – (addresses, networks, minimum) |
| POST | `/crypto/deposit/submit` | user | `{ asset, amount, txHash }` |
| GET | `/crypto/deposit/list` | user | – (own requests, newest first) |
| GET | `/admin/deposits?status=pending` | admin | – |
| POST | `/admin/deposit/decide` | admin | `{ depositId, decision: "approve"\|"reject", note? }` |

Approval credits the user's USD wallet through `admin_adjust_wallet()`, so the
credit has a normal transaction row, a ledger entry, a notification, and can be
reversed like any other transaction. A transaction hash can be submitted only
once; the smallest deposit is `$10.00`.
