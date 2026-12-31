import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Stage 2 SQL schema migration", () => {
  it("defines only the requested auth and event discovery tables with constraints", async () => {
    const sql = await readFile(resolve(process.cwd(), "database/migrations/0001_create_users_tokens_categories_events.sql"), "utf8");
    for (const table of ["users", "refresh_tokens", "password_reset_tokens", "event_categories", "events"]) {
      expect(sql).toMatch(new RegExp(`CREATE TABLE ${table}\\s*\\(`));
    }
    expect(sql).toContain("REFERENCES users(id) ON DELETE CASCADE");
    expect(sql).toContain("REFERENCES event_categories(id) ON DELETE RESTRICT");
    expect(sql).toContain("CREATE UNIQUE INDEX users_email_lower_unique_idx");
    expect(sql).toContain("DEFAULT gen_random_uuid()");
    expect(sql).not.toMatch(/CREATE TABLE (venues|shows|seats|bookings|payments)\b/i);
  });

  it("adds normalized email, text token hashes, update triggers, and trigram search", async () => {
    const sql = await readFile(resolve(process.cwd(), "database/migrations/0002_normalize_auth_data_and_add_search_indexes.sql"), "utf8");
    expect(sql).toContain("users_email_normalized_check");
    expect(sql).toContain("lower(btrim(email, E' \\t\\n\\r\\f'))");
    expect(sql).toContain("ALTER COLUMN token_hash TYPE text");
    expect(sql).toContain("length(token_hash) = 64 AND token_hash ~ '^[0-9a-f]{64}$'");
    expect(sql).toContain("CREATE TRIGGER users_set_updated_at");
    expect(sql).toContain("CREATE TRIGGER event_categories_set_updated_at");
    expect(sql).toContain("CREATE TRIGGER events_set_updated_at");
    expect(sql).toContain("CREATE EXTENSION IF NOT EXISTS pg_trgm");
    expect(sql).toContain("USING gin (title gin_trgm_ops)");
  });

  it("defines Phase 3 relational integrity, non-overlapping shows, and inventory snapshots", async () => {
    const sql = await readFile(resolve(process.cwd(), "database/migrations/0003_venues_halls_seats_shows_inventory.sql"), "utf8");
    for (const table of ["cities", "venues", "halls", "seat_categories", "hall_rows", "seats", "shows", "show_seat_inventory"]) {
      expect(sql).toMatch(new RegExp(`CREATE TABLE ${table}\\s*\\(`));
    }
    expect(sql).toContain("CREATE EXTENSION IF NOT EXISTS btree_gist");
    expect(sql).toContain("EXCLUDE USING gist");
    expect(sql).toContain("hall_id WITH =");
    expect(sql).toContain("tstzrange(starts_at, ends_at, '[)') WITH &&");
    expect(sql).toContain("WHERE (status <> 'CANCELLED')");
    expect(sql).toContain("FOREIGN KEY (hall_row_id, hall_id) REFERENCES hall_rows(id, hall_id) ON DELETE RESTRICT");
    expect(sql).toContain("FOREIGN KEY (show_id, hall_id) REFERENCES shows(id, hall_id) ON DELETE RESTRICT");
    expect(sql).toContain("FOREIGN KEY (seat_id, hall_id) REFERENCES seats(id, hall_id) ON DELETE RESTRICT");
    for (const snapshot of ["row_label_snapshot", "seat_label_snapshot", "seat_category_code_snapshot", "seat_category_name_snapshot"]) expect(sql).toContain(snapshot);
    expect(sql).toContain("UNIQUE (show_id, seat_id)");
    expect(sql).toContain("EXECUTE FUNCTION evenza_set_updated_at()");
    expect(sql).not.toMatch(/DROP TABLE|TRUNCATE|DELETE FROM/i);
  });
});
