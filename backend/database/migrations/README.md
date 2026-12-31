# SQL migrations

The runner applies numbered SQL files in lexicographic order and records each filename and SHA-256 checksum in `evenza_schema_migrations`. Migration files are append-only. Do not edit a file after it has been shared or applied; create the next numbered migration instead.

- `0001`: users, refresh tokens, password reset tokens, categories, events.
- `0002`: normalized email, validated text token hashes, timestamp triggers, and `pg_trgm` event title search.
- `0003`: cities, venues, halls, seat categories, rows, seats, shows and seat inventory. `btree_gist` provides UUID equality support for the show time exclusion constraint.
- `0004`: seat hold history, bookings/items, simulated payment attempts, tickets, inventory ownership/expiry fields and related indexes.

Pending migrations and ledger entries run transactionally under a PostgreSQL transaction-scoped advisory lock. A failed migration rolls back. Transaction-incompatible statements such as `CREATE INDEX CONCURRENTLY` are not supported.

The migration role needs database `CREATE` privilege for trusted extensions `pg_trgm` and `btree_gist` when they are not installed already. No migration resets data. Validate migrations against a disposable PostgreSQL test database before applying them to a persistent database.
