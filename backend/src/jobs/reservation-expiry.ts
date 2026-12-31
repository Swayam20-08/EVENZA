import type { Pool } from "pg";
import { expireStaleReservations } from "../modules/bookings/booking.service";

export function startReservationExpiryWorker(pool: Pool, intervalMs = 15_000): () => void {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    void expireStaleReservations(pool)
      .then(({ holds, bookings }) => {
        if (holds || bookings) console.info(JSON.stringify({ level: "info", message: "Expired reservations released", holds, bookings }));
      })
      .catch((error: unknown) => console.error(JSON.stringify({ level: "error", message: "Reservation expiry worker failed", detail: error instanceof Error ? error.message : "Unknown error" })))
      .finally(() => { running = false; });
  }, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
