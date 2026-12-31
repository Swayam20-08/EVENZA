# EVENZA

**Every Event. One Place.** EVENZA is a local-first event discovery and ticket-booking platform.

## Current implementation

Phases 1–8 are implemented across a strict TypeScript Express/PostgreSQL API and a responsive React + TypeScript frontend. Customers can discover published events, select seats, create expiring holds, confirm a booking through a simulated payment, and access signed QR ticket payloads. Admins manage catalog records, customers and booking operations, view simulated revenue metrics, and verify tickets.

There is no real payment processing, card collection, paid provider, AWS resource, email delivery or media upload. QR tickets are signed by the backend and rendered in the browser. A database migration is required before new booking APIs can run.

## Local start

1. Start PostgreSQL from this directory:

   ```powershell
   docker compose up -d postgres
   ```

2. Configure `backend/.env` from [backend/.env.example](backend/.env.example). Keep the root `.env` private. Set `FRONTEND_ORIGIN=http://localhost:5173` and configure a stable `QR_TICKET_SECRET` for persistent ticket signatures.
3. From `backend`, run `npm install`, `npm run db:migrate`, `npm run db:seed`, and `npm run dev`.
4. From `frontend`, run `npm install` and `npm run dev`.
5. Open `http://localhost:5173`. The API defaults to `http://localhost:3000`.

Read [backend/README.md](backend/README.md) and [frontend/README.md](frontend/README.md) for setup, API contracts, roles, migration behavior, and implementation limits. Local `.env` files and database data are not committed. The migration runner is append-only and does not reset data.

`npm run db:seed` adds ten idempotent sample events and upcoming shows to the local `evenza` development database. The seed command is guarded against test, production, and non-local PostgreSQL targets; it preserves existing records and never truncates or deletes data.

## Production-like local Docker stack

This stack is isolated from the development Compose project and its PostgreSQL volume. The production-like database is named `evenza_prod`, persists in `evenza_prod_postgres_data`, and is not published to the host. Only Nginx is published, on `127.0.0.1:8080` by default. The backend and database communicate over a private Compose bridge network; Nginx forwards `/api/` to the backend. The frontend is built with `VITE_API_URL=/api/v1`.

Create a separate local secret file; it is ignored by Git:

```powershell
Copy-Item docker-compose.prod.env.example .env.prod
```

Replace the placeholders in `.env.prod` with private database and token secrets. Do not copy values from the development `.env` file. Then validate the Compose configuration, build both images, start the isolated database, apply the append-only migrations, and start the API and frontend:

```powershell
# Validate Compose configuration
docker compose --env-file .env.prod -f docker-compose.prod.yml config --quiet

# Build backend and frontend images
docker compose --env-file .env.prod -f docker-compose.prod.yml build

# Start isolated PostgreSQL, run append-only migrations, then start all services
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d db
docker compose --env-file .env.prod -f docker-compose.prod.yml run --rm backend node dist/src/database/migrate.js
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d
```

To re-run migrations later (idempotent; reports `count: 0` when up to date):

```powershell
docker compose --env-file .env.prod -f docker-compose.prod.yml run --rm backend node dist/src/database/migrate.js
```

Check container status, service health, frontend, API-through-Nginx, and migration ledger:

```powershell
# Container status and Docker healthchecks
docker compose --env-file .env.prod -f docker-compose.prod.yml ps

# Frontend via Nginx
Invoke-WebRequest -UseBasicParsing http://localhost:8080/healthz
Invoke-WebRequest -UseBasicParsing http://localhost:8080/

# API proxied through Nginx
Invoke-RestMethod http://localhost:8080/api/v1/events

# Backend internal health endpoint (runs inside the container; port 3000 is not published)
docker compose --env-file .env.prod -f docker-compose.prod.yml exec -T backend node -e "fetch('http://127.0.0.1:3000/health').then(async r => { console.log(r.status, await r.text()); if (!r.ok) process.exit(1); })"

# PostgreSQL readiness and migration ledger
docker compose --env-file .env.prod -f docker-compose.prod.yml exec -T db sh -c 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
'SELECT migration_name, applied_at FROM evenza_schema_migrations ORDER BY migration_name;' | docker compose --env-file .env.prod -f docker-compose.prod.yml exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

View logs:

```powershell
# Follow all services
docker compose --env-file .env.prod -f docker-compose.prod.yml logs -f

# Recent logs for a single service (db, backend, or frontend)
docker compose --env-file .env.prod -f docker-compose.prod.yml logs --tail=50 backend
```

Stop or safely clean up only the production-like stack (leaves the development `evenza-postgres` container, `evenza_evenza_postgres_data`, and `evenza_prod_postgres_data` intact):

```powershell
# Stop containers without removing them
docker compose --env-file .env.prod -f docker-compose.prod.yml stop

# Stop and remove only the production-like containers and private bridge network
docker compose --env-file .env.prod -f docker-compose.prod.yml down --remove-orphans

# Optional: remove only the local production-like images after stopping
docker image rm evenza-backend:local evenza-frontend:local
```

Do not use `down --volumes` unless you intentionally want to discard the isolated `evenza_prod` database volume, and avoid `docker system prune`. Access the UI at `http://localhost:8080` so requests match `FRONTEND_ORIGIN`. This is a local verification stack without TLS; in `NODE_ENV=production`, refresh cookies are marked `Secure`, so use a browser on `http://localhost:8080` (or terminate TLS in front of Nginx for non-localhost hosts).

## Database and booking guarantees

Migration `0004_bookings_payments_tickets.sql` adds durable holds, bookings, booking items, simulated payments, tickets, ownership constraints and expiry indexes. Seat holds and booking/payment idempotency use PostgreSQL transaction advisory locks. Seat inventory rows are locked in deterministic order, and state changes commit with their history rows. A worker releases expired holds and unpaid bookings. The deployed PostgreSQL schema, extension permissions and concurrent behavior still require real database verification.

## Planned scope

Booking and payment behavior is local simulation only. Production email delivery, actual payment gateways, seat maps backed by venue-specific graphics, cloud media storage, deployment, AWS, and later roadmap phases are not included.
