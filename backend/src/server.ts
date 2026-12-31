import { createApp } from "./app";
import { env } from "./config/env";
import { pool } from "./database/pool";
import { startReservationExpiryWorker } from "./jobs/reservation-expiry";

const stopExpiryWorker = startReservationExpiryWorker(pool);

const server = createApp(async () => {
  await pool.query("SELECT 1");
}).listen(env.port, () => {
  console.info(JSON.stringify({ level: "info", message: "EVENZA API listening", port: env.port }));
});

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(JSON.stringify({ level: "info", message: "Shutting down", signal }));
  stopExpiryWorker();
  server.close(async (error) => {
    if (error) console.error(JSON.stringify({ level: "error", message: error.message }));
    try {
      await pool.end();
    } catch (poolError) {
      const message = poolError instanceof Error ? poolError.message : "Unknown pool shutdown error";
      console.error(JSON.stringify({ level: "error", message }));
      process.exitCode = 1;
      return;
    }
    process.exitCode = error ? 1 : 0;
  });
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
