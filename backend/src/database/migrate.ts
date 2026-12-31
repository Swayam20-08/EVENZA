import { pool } from "./pool";
import { runMigrations } from "./migration-runner";

async function main(): Promise<void> {
  try {
    const applied = await runMigrations(pool);
    console.info(JSON.stringify({
      level: "info",
      message: applied.length === 0 ? "Database migrations are up to date" : "Database migrations applied",
      count: applied.length,
      migrations: applied,
    }));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown migration error";
    console.error(JSON.stringify({ level: "error", message: "Database migration failed", detail: message }));
    process.exitCode = 1;
  } finally {
    try {
      await pool.end();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown database pool shutdown error";
      console.error(JSON.stringify({ level: "error", message: "Database pool shutdown failed", detail: message }));
      process.exitCode = 1;
    }
  }
}

void main();
