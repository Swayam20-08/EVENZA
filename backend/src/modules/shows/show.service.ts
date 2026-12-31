import type { Pool } from "pg";
import { AppError } from "../../utils/app-error";
import { withTransaction } from "../../utils/transactions";

export interface ShowPrice { seatCategoryId: string; price: string }
export interface ShowInput { eventId: string; hallId: string; startsAt: string; endsAt: string; prices: ShowPrice[] }
function dbConflict(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  return String(error.code);
}

export async function createShow(pool: Pool, input: ShowInput) {
  try {
    if (new Date(input.startsAt).getTime() <= Date.now()) throw new AppError(400, "SHOW_START_PAST", "Show start time must be in the future");
    return await withTransaction(pool, async (client) => {
      const hall = await client.query<{ id: string }>(`SELECT h.id FROM halls h JOIN venues v ON v.id=h.venue_id JOIN cities c ON c.id=v.city_id
        WHERE h.id=$1 AND h.status='ACTIVE' AND v.status='ACTIVE' AND c.is_active=true FOR UPDATE OF h`, [input.hallId]);
      if (!hall.rows[0]) throw new AppError(404, "HALL_NOT_FOUND", "Active hall was not found");
      const event = await client.query("SELECT id FROM events WHERE id=$1 AND status='PUBLISHED'", [input.eventId]);
      if (!event.rows[0]) throw new AppError(400, "EVENT_UNAVAILABLE", "Published event was not found");
      const categories = await client.query<{ id: string }>(
        `SELECT DISTINCT s.seat_category_id AS id FROM seats s JOIN hall_rows r ON r.id=s.hall_row_id
         JOIN seat_categories c ON c.id=s.seat_category_id
         WHERE s.hall_id=$1 AND s.is_active=true AND r.is_active=true AND c.is_active=true`, [input.hallId]);
      const requested = new Map(input.prices.map((p) => [p.seatCategoryId, p.price]));
      if (requested.size !== input.prices.length || requested.size !== categories.rows.length || categories.rows.some((c) => !requested.has(c.id))) {
        throw new AppError(400, "SHOW_PRICING_INVALID", "Provide one price for every active seat category used by the hall");
      }
      const inserted = await client.query<{ id: string; event_id: string; hall_id: string; starts_at: Date; ends_at: Date; status: string; created_at: Date; updated_at: Date }>(
        `INSERT INTO shows(event_id,hall_id,starts_at,ends_at) VALUES($1,$2,$3,$4)
         RETURNING id,event_id,hall_id,starts_at,ends_at,status,created_at,updated_at`,
        [input.eventId, input.hallId, input.startsAt, input.endsAt]);
      const show = inserted.rows[0]!;
      const priceJson = JSON.stringify(input.prices.map((p) => ({ categoryId: p.seatCategoryId, amount: p.price })));
      const inventory = await client.query(
        `INSERT INTO show_seat_inventory(show_id,hall_id,seat_id,seat_category_id,row_label_snapshot,seat_label_snapshot,
           seat_category_code_snapshot,seat_category_name_snapshot,price_amount)
         SELECT $1,s.hall_id,s.id,c.id,r.label,s.seat_label,c.code,c.name,(p.amount)::numeric
         FROM seats s JOIN hall_rows r ON r.id=s.hall_row_id JOIN seat_categories c ON c.id=s.seat_category_id
         JOIN jsonb_to_recordset($2::jsonb) AS p("categoryId" uuid, amount text) ON p."categoryId"=c.id
         WHERE s.hall_id=$3 AND s.is_active=true AND r.is_active=true AND c.is_active=true`,
        [show.id, priceJson, input.hallId]);
      const activeSeats = await client.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM seats s JOIN hall_rows r ON r.id=s.hall_row_id
         WHERE s.hall_id=$1 AND s.is_active=true AND r.is_active=true`, [input.hallId]);
      if (Number(activeSeats.rows[0]?.count ?? 0) !== inventory.rowCount) throw new AppError(409, "HALL_LAYOUT_CHANGED", "Hall layout changed while creating the show");
      return { id: show.id, eventId: show.event_id, hallId: show.hall_id, startsAt: show.starts_at.toISOString(), endsAt: show.ends_at.toISOString(), status: show.status, createdAt: show.created_at.toISOString(), updatedAt: show.updated_at.toISOString(), inventoryCount: inventory.rowCount };
    });
  } catch (error) {
    if (dbConflict(error) === "23P01") throw new AppError(409, "SHOW_TIME_CONFLICT", "The hall already has a show during this time");
    if (dbConflict(error) === "23505") throw new AppError(409, "SHOW_CONFLICT", "Show conflicts with existing data");
    throw error;
  }
}

const showSelect = `SELECT sh.id,sh.event_id,sh.hall_id,sh.starts_at,sh.ends_at,sh.status,sh.created_at,sh.updated_at,
 e.title AS event_title,h.name AS hall_name,v.name AS venue_name,c.name AS city_name
 FROM shows sh JOIN events e ON e.id=sh.event_id JOIN halls h ON h.id=sh.hall_id JOIN venues v ON v.id=h.venue_id JOIN cities c ON c.id=v.city_id`;
export async function listShows(pool: Pool, filters: { eventId?: string | undefined; cityId?: string | undefined; from?: string | undefined; to?: string | undefined; page: number; pageSize: number }, admin = false) {
  const values: unknown[] = [];
  const where: string[] = [];
  if (!admin) where.push("sh.status='SCHEDULED' AND e.status='PUBLISHED' AND h.status='ACTIVE' AND v.status='ACTIVE' AND c.is_active=true");
  if (filters.eventId) { values.push(filters.eventId); where.push(`sh.event_id=$${values.length}`); }
  if (filters.cityId) { values.push(filters.cityId); where.push(`v.city_id=$${values.length}`); }
  if (filters.from) { values.push(filters.from); where.push(`sh.starts_at >= $${values.length}`); }
  if (filters.to) { values.push(filters.to); where.push(`sh.starts_at < $${values.length}`); }
  values.push(filters.pageSize, (filters.page - 1) * filters.pageSize);
  const result = await pool.query(`${showSelect} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY sh.starts_at,sh.id LIMIT $${values.length - 1} OFFSET $${values.length}`, values);
  return result.rows.map((r) => ({ id: r.id, eventId: r.event_id, eventTitle: r.event_title, hallId: r.hall_id, hallName: r.hall_name, venueName: r.venue_name, cityName: r.city_name, startsAt: r.starts_at.toISOString(), endsAt: r.ends_at.toISOString(), status: r.status }));
}
export async function getShow(pool: Pool, id: string, admin = false) {
  const result = await pool.query(`${showSelect} WHERE sh.id=$1 ${admin ? "" : "AND sh.status='SCHEDULED' AND e.status='PUBLISHED' AND h.status='ACTIVE' AND v.status='ACTIVE' AND c.is_active=true"}`, [id]);
  const r = result.rows[0];
  if (!r) throw new AppError(404, "SHOW_NOT_FOUND", "Show was not found");
  return { id: r.id, eventId: r.event_id, eventTitle: r.event_title, hallId: r.hall_id, hallName: r.hall_name, venueName: r.venue_name, cityName: r.city_name, startsAt: r.starts_at.toISOString(), endsAt: r.ends_at.toISOString(), status: r.status, createdAt: r.created_at.toISOString(), updatedAt: r.updated_at.toISOString() };
}
export async function listShowSeats(pool: Pool, showId: string) {
  const result = await pool.query(`SELECT i.id,i.seat_id,i.row_label_snapshot,i.seat_label_snapshot,i.seat_category_code_snapshot,i.seat_category_name_snapshot,i.price_amount,i.status
    FROM show_seat_inventory i JOIN shows sh ON sh.id=i.show_id JOIN events e ON e.id=sh.event_id
    WHERE i.show_id=$1 AND sh.status='SCHEDULED' AND e.status='PUBLISHED' ORDER BY i.row_label_snapshot,i.seat_label_snapshot`, [showId]);
  if (!result.rows.length && !(await pool.query("SELECT 1 FROM shows WHERE id=$1", [showId])).rows[0]) throw new AppError(404, "SHOW_NOT_FOUND", "Show was not found");
  return result.rows.map((r) => ({ id: r.id, seatId: r.seat_id, rowLabel: r.row_label_snapshot, seatLabel: r.seat_label_snapshot, category: { code: r.seat_category_code_snapshot, name: r.seat_category_name_snapshot }, price: String(r.price_amount), status: r.status }));
}
export async function cancelShow(pool: Pool, id: string) {
  return withTransaction(pool, async (client) => {
    const lookup = await client.query<{ hall_id: string }>("SELECT hall_id FROM shows WHERE id=$1", [id]);
    const hallId = lookup.rows[0]?.hall_id;
    if (!hallId) throw new AppError(404, "SHOW_NOT_FOUND", "Scheduled show was not found");
    await client.query("SELECT id FROM halls WHERE id=$1 FOR UPDATE", [hallId]);
    const result = await client.query("UPDATE shows SET status='CANCELLED' WHERE id=$1 AND status='SCHEDULED' RETURNING id", [id]);
    if (!result.rows[0]) throw new AppError(404, "SHOW_NOT_FOUND", "Scheduled show was not found");
    await client.query("UPDATE seat_holds SET status='RELEASED' WHERE show_id=$1 AND status='ACTIVE'", [id]);
    await client.query("UPDATE bookings SET status='CANCELLED' WHERE show_id=$1 AND status IN ('PENDING_PAYMENT','CONFIRMED')", [id]);
    await client.query("UPDATE payments SET status='REFUNDED' WHERE booking_id IN (SELECT id FROM bookings WHERE show_id=$1 AND status='CANCELLED') AND status='SUCCEEDED'", [id]);
    await client.query("UPDATE tickets SET status='CANCELLED' WHERE show_id=$1 AND status='VALID'", [id]);
    await client.query(`UPDATE show_seat_inventory SET status='BLOCKED',hold_id=NULL,booking_id=NULL,held_by_user_id=NULL,hold_expires_at=NULL
      WHERE show_id=$1`, [id]);
    return { id, status: "CANCELLED" };
  });
}

export async function updateShowTime(pool: Pool, id: string, input: { startsAt?: string | undefined; endsAt?: string | undefined }) {
  try {
    if (input.startsAt && new Date(input.startsAt).getTime() <= Date.now()) throw new AppError(400, "SHOW_START_PAST", "Show start time must be in the future");
    return await withTransaction(pool, async (client) => {
      const lookup = await client.query<{ hall_id: string }>("SELECT hall_id FROM shows WHERE id=$1", [id]);
      const hallId = lookup.rows[0]?.hall_id;
      if (!hallId) throw new AppError(404, "SHOW_NOT_FOUND", "Show was not found");
      await client.query("SELECT id FROM halls WHERE id=$1 FOR UPDATE", [hallId]);
      const current = await client.query<{ hall_id: string; starts_at: Date; ends_at: Date; status: string }>("SELECT hall_id,starts_at,ends_at,status FROM shows WHERE id=$1 FOR UPDATE", [id]);
      const show = current.rows[0];
      if (!show) throw new AppError(404, "SHOW_NOT_FOUND", "Show was not found");
      if (show.status !== "SCHEDULED") throw new AppError(409, "SHOW_NOT_EDITABLE", "Only scheduled shows can be updated");
      const result = await client.query<{ id: string; event_id: string; hall_id: string; starts_at: Date; ends_at: Date; status: string; created_at: Date; updated_at: Date }>(
        `UPDATE shows SET starts_at=COALESCE($2,starts_at),ends_at=COALESCE($3,ends_at) WHERE id=$1
         RETURNING id,event_id,hall_id,starts_at,ends_at,status,created_at,updated_at`,
        [id, input.startsAt ?? null, input.endsAt ?? null]);
      const updated = result.rows[0]!;
      return { id: updated.id, eventId: updated.event_id, hallId: updated.hall_id, startsAt: updated.starts_at.toISOString(), endsAt: updated.ends_at.toISOString(), status: updated.status, createdAt: updated.created_at.toISOString(), updatedAt: updated.updated_at.toISOString() };
    });
  } catch (error) {
    if (dbConflict(error) === "23P01") throw new AppError(409, "SHOW_TIME_CONFLICT", "The hall already has a show during this time");
    if (dbConflict(error) === "23514") throw new AppError(400, "SHOW_TIME_INVALID", "Show end must be after start");
    throw error;
  }
}
