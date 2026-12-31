# EVENZA backend

## Implemented functionality

The backend provides registration/login, access-token authentication, rotating refresh cookies, logout, password change/reset, user profiles, event discovery, venue/show management, seat selection and availability, expiring holds, bookings and cancellation, simulated payments, signed QR tickets, ticket verification, customer management, and admin analytics.

The API uses PostgreSQL through `pg`, with parameterized SQL, transactions and row locks. It has no ORM. Payment simulation accepts only a success/failure outcome and never collects card details. Password reset returns a development/test token for local delivery; there is no email provider. Venue image references use the existing local media-storage abstraction; uploads and serving are not implemented.

**Not implemented:** real payment processing, email delivery, media upload/serving, waiting rooms, AWS, deployment infrastructure, or later roadmap phases.

## Local setup and run

Prerequisites: Node.js compatible with the lockfile, npm, and Docker Desktop or another local PostgreSQL 17 server.

From the repository root:

```powershell
docker compose up -d postgres
docker compose ps postgres
```

From `backend`, install dependencies and create `backend/.env` from `.env.example`. The app loads backend `.env` first and the existing root `.env` as a fallback; root PostgreSQL values are not copied into the backend file. Generate a private access-token secret, set `JWT_ACCESS_SECRET` in `backend/.env`, then:

```powershell
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

The API listens on port `3000` by default. `GET http://localhost:3000/health` runs `SELECT 1` against PostgreSQL. Stop the development server with Ctrl+C; the pool is closed during shutdown.

`npm run db:seed` inserts ten clearly named local sample events across Ahmedabad, Mumbai, Delhi, Bengaluru and Kolkata, plus categories, venues, halls, layouts, two upcoming shows per event, and seat inventory. It is idempotent: matching seed records are reused, and only missing layout or inventory records are added. The script runs in one transaction and never truncates or deletes records. It refuses to run unless `NODE_ENV=development`, the PostgreSQL URL uses a loopback host, and the database name is exactly `evenza`; it cannot target the test or production database. On rerun, existing future sample shows are retained, while expired sample show slots are moved forward.

## Environment variables

| Variable | Required | Default / use |
| --- | --- | --- |
| `NODE_ENV` | No | `development`; `development`, `test`, or `production` |
| `PORT` | No | `3000` |
| `FRONTEND_ORIGIN` | No | `http://localhost:5173`; credentialed CORS origin |
| `TRUST_PROXY_HOPS` | No | `0`; set to `1` only when one trusted reverse proxy (the production-like Nginx service) is in front of the API |
| `JWT_ACCESS_SECRET` | Yes | At least 32 characters; keep private |
| `QR_TICKET_SECRET` | Recommended | Stable secret of at least 32 characters. If omitted, ticket signatures use `JWT_ACCESS_SECRET`; rotating that key then invalidates displayed ticket QR payloads. Keep it out of the frontend. |
| `ACCESS_TOKEN_TTL_SECONDS` | No | `900`, constrained to 60–3600 |
| `REFRESH_TOKEN_TTL_DAYS` | No | `30`, constrained to 1–90 |
| `PASSWORD_RESET_TTL_MINUTES` | No | `30`, constrained to 5–120 |
| `DATABASE_URL` | Alternative | PostgreSQL URL override; otherwise derived from `POSTGRES_*` |
| `POSTGRES_DB` | Unless `DATABASE_URL` is set | Database name, read from root `.env` fallback |
| `POSTGRES_USER` | Unless `DATABASE_URL` is set | Database user, read from root `.env` fallback |
| `POSTGRES_PASSWORD` | Unless `DATABASE_URL` is set | Database password, read from root `.env` fallback |
| `POSTGRES_PORT` | Unless `DATABASE_URL` is set | PostgreSQL port; Compose maps it to `5433` |
| `POSTGRES_HOST` | No | `localhost`; set to the Compose service name `db` inside the production-like network |
| `TEST_DATABASE_URL` | Test mode | Must point to a database name ending in `_test`; current automated tests use fake clients and do not connect to it |

In `NODE_ENV=test`, `TEST_DATABASE_URL` is selected instead of the development URL. Never point integration tests at development data.

## Production-like local Docker stack

The separate root `docker-compose.prod.yml` runs Node 22, PostgreSQL 17, and Nginx on an isolated Compose network and named `evenza_prod_postgres_data` volume. It publishes only Nginx at `127.0.0.1:8080` by default; the API and database have no host ports. Create an ignored root `.env.prod` from `docker-compose.prod.env.example`, replace every secret placeholder with private random values, and use the commands in the root README. Do not use the development root `.env` for this stack.

The API image includes compiled migration code and the SQL migration files. Apply them to the isolated production-like database with `node dist/src/database/migrate.js` before starting the API/frontend services. The migration runner checks checksums, takes its PostgreSQL advisory lock, and uses a transaction. The image runs as the unprivileged `node` user. `TRUST_PROXY_HOPS=1` is set only for this stack so API rate limits can use Nginx's forwarded client address.

## Database model and migrations

Migrations are ordered, append-only SQL files under `database/migrations`. `npm run db:migrate` obtains a PostgreSQL advisory lock, checks stored migration checksums in `evenza_schema_migrations`, and applies pending SQL transactionally. It does not reset or delete data. Do not edit a migration that may have been shared or applied; append a new numbered migration instead.

- `0001`: users, refresh tokens, password-reset tokens, event categories, events.
- `0002`: normalized email and token hash constraints, automatic timestamps, `pg_trgm` search index.
- `0003`: cities, venues, halls, seat categories, hall rows, seats, shows, and show seat inventory.
- `0004`: expiring seat holds and hold history, bookings/items, simulated payment attempts, signed tickets, inventory ownership fields/checks, and expiry/reporting indexes.

The relational chain is city → venue → hall → rows → seats. Shows reference an event and a hall. Inventory references both a show and its hall, plus a seat in that same hall; composite foreign keys prevent cross-hall references. `ON DELETE RESTRICT` on venue/show/layout history protects records used by show inventory. Unused category/status records can be deactivated instead of removed.

Migration `0003` installs trusted PostgreSQL extension `btree_gist`, then defines a GiST exclusion constraint over hall equality and half-open show time ranges. This permits back-to-back shows and rejects overlapping non-cancelled shows, including concurrent attempts. Applying the extension still requires the migration role to have database `CREATE` permission. If it does not, ask the database administrator to grant the required permission or install the extension before running the migration. No application code or test run automatically applies migrations.

Each show inventory row snapshots row label, seat label, category code/name, and price. Migration `0004` extends its state to `AVAILABLE`, `HELD`, `BOOKED`, or `BLOCKED` with ownership/expiry checks. Seat holds last five minutes; pending payment bookings have a ten-minute deadline. A background worker runs every 15 seconds. Availability queries treat expired holds as available immediately; hold requests lock/reclaim selected expired seats, and booking attempts release an expired hold before returning a conflict. Hold, booking, and payment operations serialize idempotency keys using transaction advisory locks. Selected inventory rows are locked before availability is changed. Show cancellation releases holds, cancels bookings/tickets, records simulated refunds for successful simulated payments, and blocks inventory in one transaction.

Simulated payment accepts only `SUCCESS` or `FAILURE`; no card fields exist. Successful payment confirms the booking, marks inventory booked, and issues one ticket per booking item. Ticket QR payloads are versioned HMAC signatures and are verified against ticket state. Admin verification can mark a valid ticket as used once. Customer booking cancellation is available before show start and releases its seats; successful simulated charges are marked `REFUNDED` (no money moves).

To grant an existing active account admin role, run from `backend`:

```powershell
npm run user:promote-admin -- admin@example.com
```

This operator command requires access to the configured database.

## API endpoints

All endpoints return JSON. Successful responses generally wrap resources in `{ "data": ... }`; errors use `{ "error": { "code", "message" } }`. Admin endpoints require a valid bearer access token for an `ADMIN` account. Customers may use public discovery routes but cannot manage catalog, layouts, or shows.

### Existing endpoints

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | Public | App and database connectivity |
| POST | `/api/v1/auth/register` | Public | Register customer |
| POST | `/api/v1/auth/login` | Public | Login; returns access JWT and sets HTTP-only refresh cookie |
| POST | `/api/v1/auth/refresh` | Refresh cookie | Rotate refresh token |
| POST | `/api/v1/auth/logout` | Public | Revoke refresh token and clear cookie |
| POST | `/api/v1/auth/password/forgot` | Public | Start password reset |
| POST | `/api/v1/auth/password/reset` | Public | Consume reset token once |
| POST | `/api/v1/auth/password/change` | Authenticated | Change password and revoke sessions |
| GET, PATCH | `/api/v1/users/me` | Authenticated | Read/update current profile |
| GET | `/api/v1/categories`, `/api/v1/categories/:id` | Public | Event category discovery |
| POST, PATCH, DELETE | `/api/v1/categories[/:id]` | Admin | Manage event categories |
| GET | `/api/v1/events`, `/api/v1/events/:id` | Public | Published event discovery |
| GET | `/api/v1/events/admin[/:id]` | Admin | Include draft events |
| POST, PATCH, DELETE | `/api/v1/events[/:id]` | Admin | Manage events |
| PATCH | `/api/v1/events/:id/publish`, `/api/v1/events/:id/unpublish` | Admin | Change event publication state |
| GET | `/api/v1/users/admin` | Admin | Search/paginate customer accounts |
| PATCH | `/api/v1/users/admin/:id/status` | Admin | Activate/disable a customer; disabling revokes refresh tokens |

Event listing accepts `page`, `pageSize` (max 100), `search`, `categoryId`, `language`, `eventType`, and allowlisted `sort` (`newest`, `oldest`, `title`). Admin listing also accepts `status`.

### Phase 3 endpoints

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/cities` | Public | List active cities |
| GET | `/api/v1/cities/admin` | Admin | Include inactive cities |
| POST, PATCH | `/api/v1/cities[/:id]` | Admin | Create/update city; body uses `name`, `state`, `countryCode`, `timezone`, and optional `isActive` |
| GET | `/api/v1/venues` | Public | Page active venues; optional `cityId`, `page`, `pageSize` |
| GET | `/api/v1/venues/:id` | Public | Venue details and active halls |
| GET | `/api/v1/venues/admin/:id` | Admin | Venue details including inactive halls |
| POST, PATCH | `/api/v1/venues[/:id]` | Admin | Create/update venue; body includes `cityId`, `name`, `addressLine1`, `postalCode`, optional address/description/`imageRef`/status |
| GET | `/api/v1/seat-categories` | Public | List active seat categories |
| GET | `/api/v1/seat-categories/admin` | Admin | Include inactive categories |
| POST, PATCH | `/api/v1/seat-categories[/:id]` | Admin | Manage category code, name, description, display order, active state |
| GET | `/api/v1/halls/venues/:venueId/halls` | Public | List active halls for a venue |
| POST | `/api/v1/halls/venues/:venueId/halls` | Admin | Create hall with `name`, `hallType`, optional `description` |
| PATCH | `/api/v1/halls/:id` | Admin | Update hall details/status |
| GET | `/api/v1/halls/:id/layout` | Public | Return active rows with nested active seats and categories |
| POST | `/api/v1/halls/:id/rows` | Admin | Add row `{ "label": "A", "displayOrder": 1 }` |
| PATCH | `/api/v1/halls/:id/rows/:rowId` | Admin | Update row label/order/active state |
| POST | `/api/v1/halls/:id/seats` | Admin | Add up to 300 seats in one request |
| PATCH | `/api/v1/halls/seats/:id` | Admin | Update seat number, label, category, order, or active state |
| GET | `/api/v1/shows` | Public | List scheduled shows for published events; filters: `eventId`, `cityId`, `from`, `to`, `page`, `pageSize` |
| GET | `/api/v1/shows/:id` | Public | Published scheduled show details |
| GET | `/api/v1/shows/:id/seats` | Public | Live seat availability (`AVAILABLE`, `HELD`, `BOOKED`, `BLOCKED`) |
| GET | `/api/v1/shows/admin` | Admin | Include non-public show records in listing |
| GET | `/api/v1/shows/admin/:id` | Admin | Admin show details |
| POST | `/api/v1/shows` | Admin | Schedule show and generate inventory |
| PATCH | `/api/v1/shows/:id` | Admin | Change scheduled show start/end |
| POST | `/api/v1/shows/:id/cancel` | Admin | Cancel and block its inventory |
| POST | `/api/v1/shows/:id/holds` | Authenticated | Hold 1–10 unique seats; requires `Idempotency-Key` header |
| DELETE | `/api/v1/shows/holds/:holdId` | Hold owner | Release an active hold early |
| GET, POST | `/api/v1/bookings` | Authenticated | Booking history; create from `{ "holdId": "uuid" }` with `Idempotency-Key` |
| GET | `/api/v1/bookings/:id` | Booking owner | Booking details and item snapshots |
| POST | `/api/v1/bookings/:id/cancel` | Booking owner | Cancel before show start and release inventory |
| GET | `/api/v1/bookings/:id/payments` | Booking owner | Payment attempt history |
| POST | `/api/v1/bookings/:id/payments` | Booking owner | Simulate `{ "outcome": "SUCCESS" }` or `FAILURE`; requires `Idempotency-Key` |
| GET | `/api/v1/tickets` | Authenticated | Ticket history |
| GET | `/api/v1/tickets/:id/qr` | Ticket owner | Get signed payload for an active ticket |
| POST | `/api/v1/tickets/verify` | Admin | Verify `{ "qrPayload": "EVZ1…", "markUsed": true }` |
| GET | `/api/v1/admin/dashboard` | Admin | Booking counts, daily trend and simulated net revenue; optional `from`/`to` dates |
| GET | `/api/v1/admin/bookings` | Admin | Search/paginate customer bookings |
| POST | `/api/v1/admin/bookings/:id/cancel` | Admin | Cancel a booking before show start |

Example show request (the price is a decimal string with at most two fractional digits):

```json
{
  "eventId": "00000000-0000-4000-8000-000000000001",
  "hallId": "00000000-0000-4000-8000-000000000002",
  "startsAt": "2027-08-01T18:00:00Z",
  "endsAt": "2027-08-01T20:00:00Z",
  "prices": [{ "seatCategoryId": "00000000-0000-4000-8000-000000000003", "price": "25.00" }]
}
```

Show creation requires a published event, active hall, and exactly one price for each active seat category used by its active seats. It locks the hall while creating the show and inventory in a transaction. The database exclusion constraint is the final schedule concurrency guard; overlapping times return `409 SHOW_TIME_CONFLICT`. Updates do not change hall/event or rewrite show inventory snapshots.

Idempotency keys must contain 8–128 safe ASCII characters. Reusing a key for a different request returns `409`. Multiple expiry workers use `SKIP LOCKED`; live multi-instance behavior still needs integration testing.

## Security and performance notes

Helmet headers, exact-origin credentialed CORS, a 100 KB JSON body limit, Zod schemas and a 300-request/minute API limiter are enabled; auth, holds, payments and ticket verification have additional limits. The current express-rate-limit store is process-local, so multi-instance deployments need a shared store before relying on globally consistent limits. SQL query inputs are parameterized and sort choices are allowlisted. Error responses omit database details; server logs use structured JSON. Do not log access tokens, refresh cookies, passwords, reset tokens or QR payloads.

The QR ticket HMAC secret must remain stable. Configure a random `QR_TICKET_SECRET` of at least 32 characters and keep it separate from frontend variables. If omitted, the API falls back to `JWT_ACCESS_SECRET` for local compatibility.

Indexes cover show-seat lookup/expiry, hold and booking expiry, user booking history, admin name/email substring search, payment reporting and ticket lookup. Query plans, lock contention, booking throughput, rate limits behind a reverse proxy, and real deployment logging/monitoring still need performance and security review. This project does not include an external monitoring service.

## Tests and checks

Tests use Vitest and Supertest with fake PostgreSQL clients; they never modify development or test database data. Mock tests do not establish actual PostgreSQL locking, migration execution or extension availability. See [../frontend/README.md](../frontend/README.md) for frontend run instructions.

```powershell
npm run typecheck
npm run build
npm test
npm audit
```
