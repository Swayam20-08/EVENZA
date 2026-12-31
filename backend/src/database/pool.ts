import { Pool } from "pg";
import { env } from "../config/env";

export const pool = new Pool({
  connectionString: env.databaseUrl,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

pool.on("error", (error) => {
  console.error(JSON.stringify({
    level: "error",
    message: "Unexpected error from idle PostgreSQL client",
    detail: error.message,
    timestamp: new Date().toISOString(),
  }));
});
