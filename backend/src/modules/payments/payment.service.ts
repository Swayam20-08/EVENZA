import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { AppError } from "../../utils/app-error";
import { withTransaction } from "../../utils/transactions";
import { databaseErrorCode, idempotencyDigest } from "../bookings/booking.service";
import { ticketQrPayload } from "../tickets/ticket.service";

export async function simulatePayment(pool: Pool, userId: string, bookingId: string, idempotencyKey: string, outcome: "SUCCESS" | "FAILURE") {
  const requestHash = idempotencyDigest(`${bookingId}:${outcome}`);
  return withTransaction(pool, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`payment:${userId}:${idempotencyKey}`]);
    const prior = await client.query("SELECT id,booking_id,status,amount,request_hash,created_at FROM payments WHERE user_id=$1 AND idempotency_key=$2 FOR UPDATE", [userId, idempotencyKey]);
    const old = prior.rows[0];
    if (old) {
      if (old.request_hash !== requestHash) throw new AppError(409, "IDEMPOTENCY_KEY_REUSED", "This idempotency key was already used for a different payment attempt");
      const oldTickets = old.status === "SUCCEEDED" ? await client.query("SELECT id,user_id,show_id FROM tickets WHERE booking_id=$1 AND status='VALID' ORDER BY id", [old.booking_id]) : { rows: [] };
      return { payment: { id: old.id, status: old.status, amount: String(old.amount), createdAt: old.created_at.toISOString() }, tickets: oldTickets.rows.map((ticket) => ({ id: ticket.id, qrPayload: ticketQrPayload(ticket.id, ticket.user_id, ticket.show_id) })) };
    }
    const selected = await client.query("SELECT id,show_id,status,total_amount,expires_at FROM bookings WHERE id=$1 AND user_id=$2 FOR UPDATE", [bookingId, userId]);
    const booking = selected.rows[0];
    if (!booking) throw new AppError(404, "BOOKING_NOT_FOUND", "Booking was not found");
    if (booking.status !== "PENDING_PAYMENT" || new Date(booking.expires_at).getTime() <= Date.now()) throw new AppError(409, "BOOKING_NOT_PAYABLE", "Booking is no longer awaiting payment");
    if (outcome === "SUCCESS") {
      const show = await client.query(`SELECT sh.status,sh.starts_at,e.status AS event_status,h.status AS hall_status,v.status AS venue_status,c.is_active
        FROM shows sh JOIN events e ON e.id=sh.event_id JOIN halls h ON h.id=sh.hall_id JOIN venues v ON v.id=h.venue_id JOIN cities c ON c.id=v.city_id
        WHERE sh.id=$1`, [booking.show_id]);
      const details = show.rows[0];
      if (!details || details.status !== "SCHEDULED" || details.event_status !== "PUBLISHED" || details.hall_status !== "ACTIVE" || details.venue_status !== "ACTIVE" || !details.is_active || new Date(details.starts_at).getTime() <= Date.now()) throw new AppError(409, "SHOW_UNAVAILABLE", "Show is no longer available for payment");
    }
    const payment = await client.query(`INSERT INTO payments(booking_id,user_id,idempotency_key,request_hash,status,amount,simulated_reference)
      VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,status,amount,created_at`,
    [bookingId, userId, idempotencyKey, requestHash, outcome === "SUCCESS" ? "SUCCEEDED" : "FAILED", booking.total_amount, `SIM-${randomUUID()}`]);
    if (outcome === "FAILURE") {
      const row = payment.rows[0]!;
      return { payment: { id: row.id, status: row.status, amount: String(row.amount), createdAt: row.created_at.toISOString() }, tickets: [] };
    }
    await client.query("UPDATE bookings SET status='CONFIRMED' WHERE id=$1 AND status='PENDING_PAYMENT'", [bookingId]);
    await client.query("UPDATE show_seat_inventory SET status='BOOKED',hold_expires_at=NULL WHERE booking_id=$1 AND status='HELD'", [bookingId]);
    const createdTickets = await client.query(`INSERT INTO tickets(booking_id,booking_item_id,show_id,user_id)
      SELECT bi.booking_id,bi.id,bi.show_id,$2 FROM booking_items bi WHERE bi.booking_id=$1
      ON CONFLICT (booking_item_id) DO NOTHING RETURNING id,user_id,show_id`, [bookingId, userId]);
    const tickets = createdTickets.rows.map((ticket) => ({ id: ticket.id, qrPayload: ticketQrPayload(ticket.id, ticket.user_id, ticket.show_id) }));
    const row = payment.rows[0]!;
    return { payment: { id: row.id, status: row.status, amount: String(row.amount), createdAt: row.created_at.toISOString() }, tickets };
  }).catch((error: unknown) => {
    if (databaseErrorCode(error) === "23505") throw new AppError(409, "PAYMENT_CONFLICT", "Payment attempt conflicts with an existing payment");
    throw error;
  });
}

export async function listPayments(pool: Pool, bookingId: string, userId: string) {
  const result = await pool.query("SELECT id,status,amount,simulated_reference,created_at FROM payments WHERE booking_id=$1 AND user_id=$2 ORDER BY created_at,id", [bookingId, userId]);
  return result.rows.map((row) => ({ id: row.id, status: row.status, amount: String(row.amount), reference: row.simulated_reference, createdAt: row.created_at.toISOString() }));
}
