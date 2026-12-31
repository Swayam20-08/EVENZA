import { Router } from "express";
import { z } from "zod";
import type { Pool } from "pg";
import { authenticate, requireRole } from "../../middleware/authentication";
import { AppError } from "../../utils/app-error";
import { cancelBooking } from "../bookings/booking.service";

const date = z.string().date();
const filters = z.object({ from: date.optional(), to: date.optional() }).strict().refine((value) => {
  if (!value.from || !value.to) return true;
  const days = (Date.parse(`${value.to}T00:00:00Z`) - Date.parse(`${value.from}T00:00:00Z`)) / 86_400_000;
  return days >= 0 && days <= 366;
}, "Date range must be ordered and no longer than 366 days");
const paging = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25), search: z.string().trim().max(120).optional(), status: z.enum(["PENDING_PAYMENT", "CONFIRMED", "CANCELLED", "EXPIRED"]).optional() }).strict();

export function createAdminRouter(pool: Pool): Router {
  const router = Router();
  router.use(authenticate(pool), requireRole("ADMIN"));
  router.get("/dashboard", async (req, res, next) => {
    try {
      const input = filters.parse(req.query);
      const from = input.from ?? new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10);
      const to = input.to ?? new Date().toISOString().slice(0, 10);
      const summary = await pool.query(`SELECT
        (SELECT count(*)::int FROM bookings WHERE created_at >= $1::date AND created_at < ($2::date + interval '1 day')) AS bookings,
        (SELECT count(*)::int FROM bookings WHERE status='CONFIRMED' AND created_at >= $1::date AND created_at < ($2::date + interval '1 day')) AS confirmed_bookings,
        (SELECT count(*)::int FROM users WHERE role='CUSTOMER' AND status='ACTIVE') AS active_customers,
        (SELECT count(*)::int FROM tickets WHERE issued_at >= $1::date AND issued_at < ($2::date + interval '1 day')) AS issued_tickets,
        (SELECT COALESCE(sum(CASE WHEN status='SUCCEEDED' THEN amount WHEN status='REFUNDED' THEN -amount ELSE 0 END),0)::numeric(14,2)
           FROM payments WHERE created_at >= $1::date AND created_at < ($2::date + interval '1 day')) AS simulated_net_revenue`, [from, to]);
      const trend = await pool.query(`SELECT d.day::date AS day,b.bookings,b.confirmed,p.simulated_revenue
        FROM generate_series($1::date,$2::date,interval '1 day') d(day)
        CROSS JOIN LATERAL (
          SELECT count(*)::int AS bookings,count(*) FILTER (WHERE status='CONFIRMED')::int AS confirmed
          FROM bookings WHERE created_at >= d.day AND created_at < d.day + interval '1 day'
        ) b
        CROSS JOIN LATERAL (
          SELECT COALESCE(sum(CASE WHEN status='SUCCEEDED' THEN amount WHEN status='REFUNDED' THEN -amount ELSE 0 END),0)::numeric(14,2) AS simulated_revenue
          FROM payments WHERE created_at >= d.day AND created_at < d.day + interval '1 day'
        ) p ORDER BY d.day`, [from, to]);
      res.json({ data: { range: { from, to }, summary: summary.rows[0], trend: trend.rows.map((row) => ({ day: row.day instanceof Date ? row.day.toISOString().slice(0, 10) : String(row.day).slice(0, 10), bookings: row.bookings, confirmed: row.confirmed, simulatedRevenue: String(row.simulated_revenue) })) } });
    } catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid dashboard date range") : error); }
  });
  router.get("/bookings", async (req, res, next) => {
    try {
      const input = paging.parse(req.query);
      const values: unknown[] = [];
      const where: string[] = [];
      if (input.status) { values.push(input.status); where.push(`b.status=$${values.length}`); }
      if (input.search) { values.push(`%${input.search}%`); where.push(`(u.email ILIKE $${values.length} OR e.title ILIKE $${values.length})`); }
      values.push(input.pageSize, (input.page - 1) * input.pageSize);
      const rows = await pool.query(`SELECT b.id,b.user_id,u.full_name,u.email,b.show_id,e.title AS event_title,b.status,b.total_amount,b.created_at,
        (SELECT count(*)::int FROM booking_items bi WHERE bi.booking_id=b.id) AS seat_count
        FROM bookings b JOIN users u ON u.id=b.user_id JOIN shows sh ON sh.id=b.show_id JOIN events e ON e.id=sh.event_id
        ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY b.created_at DESC,b.id LIMIT $${values.length - 1} OFFSET $${values.length}`, values);
      res.json({ data: { bookings: rows.rows.map((row) => ({ id: row.id, user: { id: row.user_id, fullName: row.full_name, email: row.email }, showId: row.show_id, eventTitle: row.event_title, status: row.status, totalAmount: String(row.total_amount), createdAt: row.created_at.toISOString(), seatCount: row.seat_count })) } });
    } catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid booking filters") : error); }
  });
  router.post("/bookings/:id/cancel", async (req, res, next) => {
    try {
      const bookingId = z.string().uuid().parse(req.params.id);
      const owner = await pool.query("SELECT user_id FROM bookings WHERE id=$1", [bookingId]);
      const userId = owner.rows[0]?.user_id;
      if (!userId) throw new AppError(404, "BOOKING_NOT_FOUND", "Booking was not found");
      res.json({ data: { booking: await cancelBooking(pool, String(userId), bookingId) } });
    } catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid booking id") : error); }
  });
  return router;
}
