import { createHmac, timingSafeEqual } from "node:crypto";
import type { Pool } from "pg";
import { env } from "../../config/env";
import { AppError } from "../../utils/app-error";
import { withTransaction } from "../../utils/transactions";

function signature(ticketId: string, userId: string, showId: string): string {
  return createHmac("sha256", env.qrTicketSecret).update(`evenza:ticket:v1:${ticketId}:${userId}:${showId}`).digest("base64url");
}
export function ticketQrPayload(ticketId: string, userId: string, showId: string): string {
  return `EVZ1.${ticketId}.${signature(ticketId, userId, showId)}`;
}
function validSignature(expected: string, supplied: string): boolean {
  const left = Buffer.from(expected);
  const right = Buffer.from(supplied);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function listTickets(pool: Pool, userId: string) {
  const result = await pool.query(`SELECT t.id,t.status,t.issued_at,t.used_at,sh.id AS show_id,sh.starts_at,e.title AS event_title,
    v.name AS venue_name,h.name AS hall_name,bi.row_label_snapshot,bi.seat_label_snapshot,bi.price_amount
    FROM tickets t JOIN shows sh ON sh.id=t.show_id JOIN events e ON e.id=sh.event_id JOIN halls h ON h.id=sh.hall_id
    JOIN venues v ON v.id=h.venue_id JOIN booking_items bi ON bi.id=t.booking_item_id
    WHERE t.user_id=$1 ORDER BY t.issued_at DESC,t.id`, [userId]);
  return result.rows.map((row) => ({ id: row.id, status: row.status, issuedAt: row.issued_at.toISOString(), usedAt: row.used_at?.toISOString?.() ?? null, showId: row.show_id, startsAt: row.starts_at.toISOString(), eventTitle: row.event_title, venueName: row.venue_name, hallName: row.hall_name, rowLabel: row.row_label_snapshot, seatLabel: row.seat_label_snapshot, price: String(row.price_amount) }));
}

export async function getTicketQr(pool: Pool, ticketId: string, userId: string) {
  const result = await pool.query("SELECT id,user_id,show_id,status FROM tickets WHERE id=$1 AND user_id=$2", [ticketId, userId]);
  const ticket = result.rows[0];
  if (!ticket) throw new AppError(404, "TICKET_NOT_FOUND", "Ticket was not found");
  if (ticket.status !== "VALID") throw new AppError(409, "TICKET_NOT_VALID", "Only valid tickets can be presented");
  return { ticketId, qrPayload: ticketQrPayload(ticketId, ticket.user_id, ticket.show_id) };
}

export async function verifyTicket(pool: Pool, payload: string, markUsed = true) {
  const match = /^EVZ1\.([0-9a-f-]{36})\.([A-Za-z0-9_-]{43})$/.exec(payload);
  if (!match) throw new AppError(400, "QR_INVALID", "Ticket QR payload is invalid");
  return withTransaction(pool, async (client) => {
    const result = await client.query(`SELECT t.id,t.user_id,t.show_id,t.status,t.issued_at,t.used_at,e.title AS event_title,
      sh.starts_at,sh.ends_at,sh.status AS show_status
      FROM tickets t JOIN shows sh ON sh.id=t.show_id JOIN events e ON e.id=sh.event_id WHERE t.id=$1 FOR UPDATE OF t`, [match[1]]);
    const ticket = result.rows[0];
    if (!ticket || !validSignature(signature(ticket.id, ticket.user_id, ticket.show_id), match[2]!)) throw new AppError(404, "TICKET_INVALID", "Ticket could not be verified");
    const now = Date.now();
    if (ticket.show_status !== "SCHEDULED" || now < new Date(ticket.starts_at).getTime() - 4 * 60 * 60 * 1000 || now > new Date(ticket.ends_at).getTime()) throw new AppError(409, "TICKET_OUTSIDE_ENTRY_WINDOW", "Ticket is not valid for entry at this time");
    if (ticket.status !== "VALID") return { valid: false, status: ticket.status, ticketId: ticket.id, eventTitle: ticket.event_title };
    if (markUsed) {
      const update = await client.query("UPDATE tickets SET status='USED',used_at=now() WHERE id=$1 AND status='VALID' RETURNING used_at", [ticket.id]);
      return { valid: true, status: "USED", ticketId: ticket.id, eventTitle: ticket.event_title, usedAt: update.rows[0]?.used_at?.toISOString?.() ?? new Date().toISOString() };
    }
    return { valid: true, status: "VALID", ticketId: ticket.id, eventTitle: ticket.event_title, startsAt: ticket.starts_at.toISOString() };
  });
}
