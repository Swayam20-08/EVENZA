import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Pool } from "pg";

const ledgerTable = "evenza_schema_migrations";
const advisoryLockKey = "7142853061001";
const migrationFilenamePattern = /^\d{4}_[a-z0-9]+(?:_[a-z0-9]+)*\.sql$/;

interface AppliedMigration {
  migration_name: string;
  checksum: string;
}

export async function runMigrations(
  database: Pick<Pool, "connect">,
  migrationsDirectory = resolve(process.cwd(), "database/migrations"),
): Promise<string[]> {
  const entries = await readdir(migrationsDirectory, { withFileTypes: true });
  const migrationNames = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".sql"))
    .map((entry) => entry.name)
    .sort();

  for (const name of migrationNames) {
    if (!migrationFilenamePattern.test(name)) {
      throw new Error(`Invalid migration filename "${name}"; expected YYYY_description.sql`);
    }
  }

  const migrations = await Promise.all(migrationNames.map(async (name) => {
    const sql = await readFile(resolve(migrationsDirectory, name), "utf8");
    return { name, sql, checksum: createHash("sha256").update(sql).digest("hex") };
  }));

  const client = await database.connect();
  let transactionOpen = false;
  let releaseError: Error | undefined;

  try {
    await client.query("BEGIN");
    transactionOpen = true;
    await client.query("SELECT pg_advisory_xact_lock($1::bigint)", [advisoryLockKey]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS ${ledgerTable} (
        migration_name text PRIMARY KEY,
        checksum text NOT NULL CHECK (checksum ~ '^[a-f0-9]{64}$'),
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const result = await client.query<AppliedMigration>(
      `SELECT migration_name, checksum FROM ${ledgerTable} ORDER BY migration_name`,
    );
    const appliedByName = new Map(result.rows.map((row) => [row.migration_name, row.checksum]));
    const appliedNow: string[] = [];

    for (const migration of migrations) {
      const existingChecksum = appliedByName.get(migration.name);
      if (existingChecksum !== undefined) {
        if (existingChecksum !== migration.checksum) {
          throw new Error(`Applied migration checksum changed: ${migration.name}`);
        }
        continue;
      }

      await client.query(migration.sql);
      await client.query(
        `INSERT INTO ${ledgerTable} (migration_name, checksum) VALUES ($1, $2)`,
        [migration.name, migration.checksum],
      );
      appliedNow.push(migration.name);
    }

    await client.query("COMMIT");
    transactionOpen = false;
    return appliedNow;
  } catch (error) {
    if (transactionOpen) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        releaseError = rollbackError instanceof Error ? rollbackError : new Error("Migration rollback failed");
        console.error(JSON.stringify({ level: "error", message: "Migration rollback failed" }));
      }
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
}
