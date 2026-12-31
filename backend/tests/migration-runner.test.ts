import { createHash } from "node:crypto";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Pool, PoolClient } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runMigrations } from "../src/database/migration-runner";

const temporaryDirectories: string[] = [];

async function migrationDirectory(files: Record<string, string>): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "evenza-migrations-"));
  temporaryDirectories.push(directory);
  await mkdir(directory, { recursive: true });
  await Promise.all(Object.entries(files).map(([name, contents]) => writeFile(join(directory, name), contents)));
  return directory;
}

function fakeDatabase(queryImplementation?: (sql: string, values?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }>) {
  const query = vi.fn(async (sql: string, values?: unknown[]) => {
    if (queryImplementation) return queryImplementation(sql, values);
    return { rows: [] };
  });
  const release = vi.fn();
  const client = { query, release } as unknown as PoolClient;
  const database = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pick<Pool, "connect">;
  return { database, query, release };
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("SQL migration runner", () => {
  it("applies migrations in filename order and records each migration", async () => {
    const directory = await migrationDirectory({
      "0002_add_second.sql": "SELECT 'second';",
      "0001_add_first.sql": "SELECT 'first';",
    });
    const { database, query, release } = fakeDatabase();

    const applied = await runMigrations(database, directory);
    const statements = query.mock.calls.map(([sql]) => sql);

    expect(applied).toEqual(["0001_add_first.sql", "0002_add_second.sql"]);
    expect(statements.indexOf("SELECT 'first';")).toBeLessThan(statements.indexOf("SELECT 'second';"));
    expect(statements.some((sql) => sql.startsWith("SELECT pg_advisory_xact_lock"))).toBe(true);
    expect(statements.filter((sql) => sql.startsWith("INSERT INTO evenza_schema_migrations"))).toHaveLength(2);
    expect(statements).toContain("COMMIT");
    expect(release).toHaveBeenCalledOnce();
  });

  it("skips a migration whose name and checksum are already in the ledger", async () => {
    const sql = "SELECT 'already applied';";
    const name = "0001_already_applied.sql";
    const directory = await migrationDirectory({ [name]: sql });
    const checksum = createHash("sha256").update(sql).digest("hex");
    const { database, query } = fakeDatabase(async (statement) => {
      if (statement.startsWith("SELECT migration_name")) {
        return { rows: [{ migration_name: name, checksum }] };
      }
      return { rows: [] };
    });

    expect(await runMigrations(database, directory)).toEqual([]);
    expect(query.mock.calls.map(([statement]) => statement)).not.toContain(sql);
  });

  it("rolls back and releases the client if a migration fails", async () => {
    const directory = await migrationDirectory({ "0001_failing_migration.sql": "INVALID SQL;" });
    const { database, query, release } = fakeDatabase(async (sql) => {
      if (sql === "INVALID SQL;") throw new Error("migration rejected");
      return { rows: [] };
    });

    await expect(runMigrations(database, directory)).rejects.toThrow("migration rejected");
    expect(query.mock.calls.map(([sql]) => sql)).toContain("ROLLBACK");
    expect(release).toHaveBeenCalledOnce();
  });

  it("rejects edits to migrations already recorded in the ledger", async () => {
    const directory = await migrationDirectory({ "0001_changed.sql": "SELECT 'changed';" });
    const { database, query } = fakeDatabase(async (sql) => {
      if (sql.startsWith("SELECT migration_name")) {
        return { rows: [{ migration_name: "0001_changed.sql", checksum: "old-checksum" }] };
      }
      return { rows: [] };
    });

    await expect(runMigrations(database, directory)).rejects.toThrow("Applied migration checksum changed");
    expect(query.mock.calls.map(([sql]) => sql)).toContain("ROLLBACK");
  });
});
