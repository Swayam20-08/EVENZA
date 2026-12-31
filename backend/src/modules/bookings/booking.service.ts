import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { AppError } from "../../utils/app-error";
import { withTransaction } from "../../utils/transactions";

const holdMinutes = 5;
const paymentMinutes = 10;
function digest(value: string): string { return createHash("sha256").update(value).digest("hex"); }
function cents(value: string): number {
  const [whole, fraction = ""] = value.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}
function code(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) return String(error.code);
  return undefined;
}
function holdResult(row: Record<string, unknown>, seats: Array<Record<string, unknown>>) {
  return { id: row.id, showId: row.show_id, status: row.status, expiresAt: new Date(row.expires_at as string | Date).toISOString(), seats: seats.map((seat) => ({ seatId: seat.seat_id, rowLabel: seat.row_label_snapshot, seatLabel: seat.seat_label_snapshot, category: seat.seat_category_name_snapshot, price: String(seat.price_amount) })) };
}

export async function listShowAvailability(pool: Pool, showId: string) {
  const result = await pool.query(`SELECT i.id,i.seat_id,i.row_label_snapshot,i.seat_label_snapshot,i.seat_category_code_snapshot,
    i.seat_category_name_snapshot,i.price_amount,
    CASE WHEN i.status='HELD' AND i.hold_expires_at<=now() THEN 'AVAILABLE' ELSE i.status END AS status,
    CASE WHEN i.hold_expires_at<=now() THEN NULL ELSE i.hold_expires_at END AS hold_expires_at
    FROM show_seat_inventory i JOIN shows sh ON sh.id=i.show_id JOIN events e ON e.id=sh.event_id
    JOIN halls h ON h.id=sh.hall_id JOIN venues v ON v.id=h.venue_id JOIN cities c ON c.id=v.city_id
    WHERE i.show_id=$1 AND sh.status='SCHEDULED' AND e.status='PUBLISHED' AND h.status='ACTIVE' AND v.status='ACTIVE' AND c.is_active=true
    ORDER BY i.row_label_snapshot,i.seat_label_snapshot`, [showId]);
  if (!result.rows.length) {
    const show = await pool.query(`SELECT 1 FROM shows sh JOIN events e ON e.id=sh.event_id JOIN halls h ON h.id=sh.hall_id
      JOIN venues v ON v.id=h.venue_id JOIN cities c ON c.id=v.city_id
      WHERE sh.id=$1 AND sh.status='SCHEDULED' AND e.status='PUBLISHED' AND h.status='ACTIVE' AND v.status='ACTIVE' AND c.is_active=true`, [showId]);
    if (!show.rows[0]) throw new AppError(404, "SHOW_NOT_FOUND", "Show was not found");
  }
  return result.rows.map((row) => ({ id: row.id, seatId: row.seat_id, rowLabel: row.row_label_snapshot, seatLabel: row.seat_label_snapshot, category: { code: row.seat_category_code_snapshot, name: row.seat_category_name_snapshot }, price: String(row.price_amount), status: row.status, holdExpiresAt: row.hold_expires_at?.toISOString?.() ?? row.hold_expires_at ?? null }));
}

export async function holdSeats(pool: Pool, userId: string, showId: string, seatIds: string[], idempotencyKey: string) {
  const normalizedIds = [...seatIds].sort();
  const requestHash = digest(JSON.stringify({ showId, seatIds: normalizedIds }));
  return withTransaction(pool, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`hold:${userId}:${idempotencyKey}`]);
    const prior = await client.query("SELECT id,show_id,status,expires_at,request_hash FROM seat_holds WHERE user_id=$1 AND idempotency_key=$2 FOR UPDATE", [userId, idempotencyKey]);
    const previous = prior.rows[0];
    if (previous) {
      if (previous.request_hash !== requestHash) throw new AppError(409, "IDEMPOTENCY_KEY_REUSED", "This idempotency key was already used for a different hold request");
      if (previous.status === "ACTIVE" && new Date(previous.expires_at).getTime() <= Date.now()) {
        await client.query("UPDATE show_seat_inventory SET status='AVAILABLE',hold_id=NULL,booking_id=NULL,held_by_user_id=NULL,hold_expires_at=NULL WHERE hold_id=$1 AND status='HELD' AND hold_expires_at<=now()", [previous.id]);
        await client.query("UPDATE seat_holds SET status='EXPIRED' WHERE id=$1 AND status='ACTIVE'", [previous.id]);
        previous.status = "EXPIRED";
      }
      const items = await client.query(`SELECT hi.seat_id,i.row_label_snapshot,i.seat_label_snapshot,i.seat_category_name_snapshot,i.price_amount
        FROM seat_hold_items hi JOIN show_seat_inventory i ON i.id=hi.inventory_id AND i.show_id=hi.show_id
        WHERE hi.hold_id=$1 ORDER BY i.row_label_snapshot,i.seat_label_snapshot`, [previous.id]);
      return holdResult(previous, items.rows);
    }
    const show = await client.query(`SELECT sh.id FROM shows sh JOIN events e ON e.id=sh.event_id JOIN halls h ON h.id=sh.hall_id
      JOIN venues v ON v.id=h.venue_id JOIN cities c ON c.id=v.city_id WHERE sh.id=$1 AND sh.status='SCHEDULED' AND e.status='PUBLISHED'
      AND h.status='ACTIVE' AND v.status='ACTIVE' AND c.is_active=true AND sh.starts_at>now()`, [showId]);
    if (!show.rows[0]) throw new AppError(404, "SHOW_UNAVAILABLE", "A future published show was not found");
    const locked = await client.query(`SELECT id,seat_id,status,hold_id,booking_id,hold_expires_at,
      (status='HELD' AND hold_expires_at<=now()) AS expired FROM show_seat_inventory
      WHERE show_id=$1 AND seat_id=ANY($2::uuid[]) ORDER BY seat_id FOR UPDATE`, [showId, normalizedIds]);
    if (locked.rows.length !== normalizedIds.length) throw new AppError(400, "SEAT_SELECTION_INVALID", "One or more seats are not part of this show");
    const expired = locked.rows.filter((seat) => seat.expired);
    if (expired.length) {
      const expiredHoldIds = expired.map((seat) => seat.hold_id).filter(Boolean);
      const expiredBookingIds = expired.map((seat) => seat.booking_id).filter(Boolean);
      if (expiredHoldIds.length) await client.query("UPDATE seat_holds SET status='EXPIRED' WHERE id=ANY($1::uuid[]) AND status='ACTIVE'", [expiredHoldIds]);
      if (expiredBookingIds.length) await client.query("UPDATE bookings SET status='EXPIRED' WHERE id=ANY($1::uuid[]) AND status='PENDING_PAYMENT'", [expiredBookingIds]);
      await client.query("UPDATE show_seat_inventory SET status='AVAILABLE',hold_id=NULL,booking_id=NULL,held_by_user_id=NULL,hold_expires_at=NULL WHERE id=ANY($1::uuid[]) AND status='HELD' AND hold_expires_at<=now()", [expired.map((seat) => seat.id)]);
      for (const seat of expired) seat.status = "AVAILABLE";
    }
    if (locked.rows.some((seat) => seat.status !== "AVAILABLE")) throw new AppError(409, "SEATS_UNAVAILABLE", "One or more selected seats are no longer available");
    const created = await client.query("INSERT INTO seat_holds(show_id,user_id,idempotency_key,request_hash,expires_at) VALUES($1,$2,$3,$4,now()+($5::int * interval '1 minute')) RETURNING id,show_id,status,expires_at,request_hash", [showId, userId, idempotencyKey, requestHash, holdMinutes]);
    const hold = created.rows[0]!;
    await client.query(`INSERT INTO seat_hold_items(hold_id,show_id,inventory_id,seat_id)
      SELECT $1,show_id,id,seat_id FROM show_seat_inventory WHERE id=ANY($2::uuid[])`, [hold.id, locked.rows.map((seat) => seat.id)]);
    await client.query(`UPDATE show_seat_inventory SET status='HELD',hold_id=$1,booking_id=NULL,held_by_user_id=$2,
      hold_expires_at=$3 WHERE id=ANY($4::uuid[]) AND status='AVAILABLE'`, [hold.id, userId, hold.expires_at, locked.rows.map((seat) => seat.id)]);
    const items = await client.query(`SELECT hi.seat_id,i.row_label_snapshot,i.seat_label_snapshot,i.seat_category_name_snapshot,i.price_amount
      FROM seat_hold_items hi JOIN show_seat_inventory i ON i.id=hi.inventory_id AND i.show_id=hi.show_id
      WHERE hi.hold_id=$1 ORDER BY i.row_label_snapshot,i.seat_label_snapshot`, [hold.id]);
    return holdResult(hold, items.rows);
  });
}

export async function releaseHold(pool: Pool, userId: string, holdId: string) {
  return withTransaction(pool, async (client) => {
    const hold = await client.query("SELECT id,show_id,status FROM seat_holds WHERE id=$1 AND user_id=$2 FOR UPDATE", [holdId, userId]);
    const row = hold.rows[0];
    if (!row) throw new AppError(404, "HOLD_NOT_FOUND", "Seat hold was not found");
    if (row.status === "RELEASED" || row.status === "EXPIRED") return { id: holdId, status: row.status };
    if (row.status !== "ACTIVE") throw new AppError(409, "HOLD_NOT_ACTIVE", "Converted seat holds cannot be released");
    await client.query("UPDATE show_seat_inventory SET status='AVAILABLE',hold_id=NULL,booking_id=NULL,held_by_user_id=NULL,hold_expires_at=NULL WHERE hold_id=$1 AND status='HELD'", [holdId]);
    await client.query("UPDATE seat_holds SET status='RELEASED' WHERE id=$1", [holdId]);
    return { id: holdId, status: "RELEASED" };
  });
}

export async function createBooking(pool: Pool, userId: string, holdId: string, idempotencyKey: string) {
  const requestHash = digest(holdId);
  const result = await withTransaction(pool, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`booking:${userId}:${idempotencyKey}`]);
    const prior = await client.query("SELECT id,show_id,status,total_amount,expires_at,request_hash FROM bookings WHERE user_id=$1 AND idempotency_key=$2 FOR UPDATE", [userId, idempotencyKey]);
    const previous = prior.rows[0];
    if (previous) {
      if (previous.request_hash !== requestHash) throw new AppError(409, "IDEMPOTENCY_KEY_REUSED", "This idempotency key was already used for a different booking request");
      return bookingDetails(client, String(previous.id), userId);
    }
    const holds = await client.query("SELECT id,show_id,status,expires_at FROM seat_holds WHERE id=$1 AND user_id=$2 FOR UPDATE", [holdId, userId]);
    const hold = holds.rows[0];
    if (!hold) throw new AppError(404, "HOLD_NOT_FOUND", "Seat hold was not found");
    if (hold.status !== "ACTIVE") throw new AppError(409, "HOLD_EXPIRED", "Seat hold expired or was already converted");
    if (new Date(hold.expires_at).getTime() <= Date.now()) {
      await client.query("UPDATE show_seat_inventory SET status='AVAILABLE',hold_id=NULL,booking_id=NULL,held_by_user_id=NULL,hold_expires_at=NULL WHERE hold_id=$1 AND status='HELD'", [holdId]);
      await client.query("UPDATE seat_holds SET status='EXPIRED' WHERE id=$1 AND status='ACTIVE'", [holdId]);
      return { expired: true as const };
    }
    const seats = await client.query(`SELECT i.id AS inventory_id,i.seat_id,i.row_label_snapshot,i.seat_label_snapshot,
      i.seat_category_code_snapshot,i.seat_category_name_snapshot,i.price_amount FROM show_seat_inventory i
      WHERE i.hold_id=$1 AND i.held_by_user_id=$2 AND i.status='HELD' ORDER BY i.seat_id FOR UPDATE`, [holdId, userId]);
    if (!seats.rows.length) throw new AppError(409, "HOLD_EMPTY", "Seat hold has no active seats");
    const totalCents = seats.rows.reduce((sum, seat) => sum + cents(String(seat.price_amount)), 0);
    const total = `${Math.floor(totalCents / 100)}.${String(totalCents % 100).padStart(2, "0")}`;
    const bookingResult = await client.query(`INSERT INTO bookings(show_id,user_id,hold_id,status,total_amount,idempotency_key,request_hash,expires_at)
      VALUES($1,$2,$3,'PENDING_PAYMENT',$4,$5,$6,now()+($7::int * interval '1 minute'))
      RETURNING id,show_id,status,total_amount,expires_at`, [hold.show_id, userId, holdId, total, idempotencyKey, requestHash, paymentMinutes]);
    const booking = bookingResult.rows[0]!;
    await client.query(`INSERT INTO booking_items(booking_id,show_id,inventory_id,seat_id,row_label_snapshot,seat_label_snapshot,
      seat_category_code_snapshot,seat_category_name_snapshot,price_amount)
      SELECT $1,$2,id,seat_id,row_label_snapshot,seat_label_snapshot,seat_category_code_snapshot,seat_category_name_snapshot,price_amount
      FROM show_seat_inventory WHERE hold_id=$3 AND status='HELD'`, [booking.id, hold.show_id, holdId]);
    await client.query(`UPDATE show_seat_inventory SET hold_id=NULL,booking_id=$1,hold_expires_at=$2
      WHERE hold_id=$3 AND status='HELD'`, [booking.id, booking.expires_at, holdId]);
    await client.query("UPDATE seat_holds SET status='CONVERTED' WHERE id=$1", [holdId]);
    return bookingDetails(client, String(booking.id), userId);
  });
  if ("expired" in result) throw new AppError(409, "HOLD_EXPIRED", "Seat hold expired; select your seats again");
  return result;
}

async function bookingDetails(client: PoolClient, id: string, userId: string) {
  const result = await client.query<{ id: string; show_id: string; status: string; total_amount: string; expires_at: Date; created_at: Date; event_title: string; starts_at: Date; ends_at: Date; venue_name: string; hall_name: string }>(`SELECT b.id,b.show_id,b.status,b.total_amount,b.expires_at,b.created_at,b.updated_at,
    e.title AS event_title,sh.starts_at,sh.ends_at,v.name AS venue_name,h.name AS hall_name
    FROM bookings b JOIN shows sh ON sh.id=b.show_id JOIN events e ON e.id=sh.event_id JOIN halls h ON h.id=sh.hall_id
    JOIN venues v ON v.id=h.venue_id WHERE b.id=$1 AND b.user_id=$2`, [id, userId]);
  const booking = result.rows[0];
  if (!booking) throw new AppError(404, "BOOKING_NOT_FOUND", "Booking was not found");
  const items = await client.query<{ id: string; seat_id: string; row_label_snapshot: string; seat_label_snapshot: string; seat_category_name_snapshot: string; price_amount: string }>("SELECT id,seat_id,row_label_snapshot,seat_label_snapshot,seat_category_name_snapshot,price_amount FROM booking_items WHERE booking_id=$1 ORDER BY row_label_snapshot,seat_label_snapshot", [id]);
  return { id: booking.id, showId: booking.show_id, status: booking.status, totalAmount: String(booking.total_amount), expiresAt: booking.expires_at.toISOString(), createdAt: booking.created_at.toISOString(), eventTitle: booking.event_title, startsAt: booking.starts_at.toISOString(), endsAt: booking.ends_at.toISOString(), venueName: booking.venue_name, hallName: booking.hall_name, items: items.rows.map((item) => ({ id: item.id, seatId: item.seat_id, rowLabel: item.row_label_snapshot, seatLabel: item.seat_label_snapshot, category: item.seat_category_name_snapshot, price: String(item.price_amount) })) };
}

export async function getBooking(pool: Pool, bookingId: string, userId: string) {
  return withTransaction(pool, (client) => bookingDetails(client, bookingId, userId));
}

export async function listBookings(pool: Pool, userId: string, page: number, pageSize: number) {
  const result = await pool.query(`SELECT b.id,b.show_id,b.status,b.total_amount,b.expires_at,b.created_at,e.title AS event_title,sh.starts_at,
    (SELECT count(*)::int FROM booking_items bi WHERE bi.booking_id=b.id) AS seat_count
    FROM bookings b JOIN shows sh ON sh.id=b.show_id JOIN events e ON e.id=sh.event_id
    WHERE b.user_id=$1 ORDER BY b.created_at DESC,b.id LIMIT $2 OFFSET $3`, [userId, pageSize, (page - 1) * pageSize]);
  return result.rows.map((row) => ({ id: row.id, showId: row.show_id, status: row.status, totalAmount: String(row.total_amount), createdAt: row.created_at.toISOString(), eventTitle: row.event_title, startsAt: row.starts_at.toISOString(), seatCount: row.seat_count }));
}

export async function cancelBooking(pool: Pool, userId: string, bookingId: string) {
  return withTransaction(pool, async (client) => {
    const lookup = await client.query(`SELECT b.show_id,sh.hall_id FROM bookings b JOIN shows sh ON sh.id=b.show_id
      WHERE b.id=$1 AND b.user_id=$2`, [bookingId, userId]);
    const location = lookup.rows[0];
    if (!location) throw new AppError(404, "BOOKING_NOT_FOUND", "Booking was not found");
    await client.query("SELECT id FROM halls WHERE id=$1 FOR UPDATE", [location.hall_id]);
    await client.query("SELECT id FROM shows WHERE id=$1 FOR UPDATE", [location.show_id]);
    const selected = await client.query("SELECT id,show_id,status FROM bookings WHERE id=$1 AND user_id=$2 FOR UPDATE", [bookingId, userId]);
    const booking = selected.rows[0];
    if (!booking) throw new AppError(404, "BOOKING_NOT_FOUND", "Booking was not found");
    if (booking.status === "CANCELLED") return { id: bookingId, status: "CANCELLED" };
    if (!["PENDING_PAYMENT", "CONFIRMED"].includes(String(booking.status))) throw new AppError(409, "BOOKING_NOT_CANCELLABLE", "Booking cannot be cancelled in its current state");
    const show = await client.query("SELECT starts_at FROM shows WHERE id=$1 FOR UPDATE", [booking.show_id]);
    if (!show.rows[0] || new Date(show.rows[0].starts_at).getTime() <= Date.now()) throw new AppError(409, "SHOW_ALREADY_STARTED", "A started show cannot be cancelled by a customer");
    const usedTicket = await client.query("SELECT 1 FROM tickets WHERE booking_id=$1 AND status='USED' LIMIT 1", [bookingId]);
    if (usedTicket.rows[0]) throw new AppError(409, "TICKET_ALREADY_USED", "A booking with a scanned ticket cannot be cancelled");
    await client.query("UPDATE bookings SET status='CANCELLED' WHERE id=$1", [bookingId]);
    await client.query("UPDATE payments SET status='REFUNDED' WHERE booking_id=$1 AND status='SUCCEEDED'", [bookingId]);
    await client.query("UPDATE tickets SET status='CANCELLED' WHERE booking_id=$1 AND status='VALID'", [bookingId]);
    await client.query("UPDATE show_seat_inventory SET status='AVAILABLE',hold_id=NULL,booking_id=NULL,held_by_user_id=NULL,hold_expires_at=NULL WHERE booking_id=$1 AND status IN ('HELD','BOOKED')", [bookingId]);
    return { id: bookingId, status: "CANCELLED" };
  });
}

export async function expireStaleReservations(pool: Pool): Promise<{ holds: number; bookings: number }> {
  return withTransaction(pool, async (client) => {
    const expiredHolds = await client.query(`SELECT id FROM seat_holds WHERE status='ACTIVE' AND expires_at<=now()
      ORDER BY expires_at,id LIMIT 100 FOR UPDATE SKIP LOCKED`);
    for (const row of expiredHolds.rows) {
      await client.query("UPDATE show_seat_inventory SET status='AVAILABLE',hold_id=NULL,booking_id=NULL,held_by_user_id=NULL,hold_expires_at=NULL WHERE hold_id=$1 AND status='HELD'", [row.id]);
      await client.query("UPDATE seat_holds SET status='EXPIRED' WHERE id=$1", [row.id]);
    }
    const expiredBookings = await client.query(`SELECT id FROM bookings WHERE status='PENDING_PAYMENT' AND expires_at<=now()
      ORDER BY expires_at,id LIMIT 100 FOR UPDATE SKIP LOCKED`);
    for (const row of expiredBookings.rows) {
      await client.query("UPDATE show_seat_inventory SET status='AVAILABLE',hold_id=NULL,booking_id=NULL,held_by_user_id=NULL,hold_expires_at=NULL WHERE booking_id=$1 AND status='HELD'", [row.id]);
      await client.query("UPDATE bookings SET status='EXPIRED' WHERE id=$1", [row.id]);
    }
    return { holds: expiredHolds.rows.length, bookings: expiredBookings.rows.length };
  });
}

export function idempotencyDigest(value: string): string { return digest(value); }
export function databaseErrorCode(error: unknown): string | undefined { return code(error); }
