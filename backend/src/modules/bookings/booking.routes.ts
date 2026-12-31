import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { Pool } from "pg";
import { authenticate } from "../../middleware/authentication";
import { AppError } from "../../utils/app-error";
import { cancelBooking, createBooking, getBooking, listBookings } from "./booking.service";
import { listPayments, simulatePayment } from "../payments/payment.service";

const id = z.string().uuid();
const key = z.string().trim().min(8).max(128).regex(/^[A-Za-z0-9._:-]+$/);
const page = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) }).strict();
const createSchema = z.object({ holdId: id }).strict();
const paymentSchema = z.object({ outcome: z.enum(["SUCCESS", "FAILURE"]) }).strict();
const limiter = rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: true, legacyHeaders: false });

export function createBookingRouter(pool: Pool): Router {
  const router = Router();
  router.use(authenticate(pool));
  router.get("/", async (req, res, next) => {
    try { const input = page.parse(req.query); res.json({ data: { bookings: await listBookings(pool, req.authUser!.id, input.page, input.pageSize) } }); }
    catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid booking filters") : e); }
  });
  router.post("/", limiter, async (req, res, next) => {
    try { res.status(201).json({ data: { booking: await createBooking(pool, req.authUser!.id, createSchema.parse(req.body).holdId, key.parse(req.header("Idempotency-Key"))) } }); }
    catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid booking request") : e); }
  });
  router.get("/:id/payments", async (req, res, next) => {
    try { const bookingId = id.parse(req.params.id); await getBooking(pool, bookingId, req.authUser!.id); res.json({ data: { payments: await listPayments(pool, bookingId, req.authUser!.id) } }); }
    catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid booking id") : e); }
  });
  router.post("/:id/payments", limiter, async (req, res, next) => {
    try {
      const bookingId = id.parse(req.params.id);
      const input = paymentSchema.parse(req.body);
      res.status(201).json({ data: await simulatePayment(pool, req.authUser!.id, bookingId, key.parse(req.header("Idempotency-Key")), input.outcome) });
    } catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid simulated payment request") : e); }
  });
  router.get("/:id", async (req, res, next) => {
    try { res.json({ data: { booking: await getBooking(pool, id.parse(req.params.id), req.authUser!.id) } }); }
    catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid booking id") : e); }
  });
  router.post("/:id/cancel", limiter, async (req, res, next) => {
    try { res.json({ data: { booking: await cancelBooking(pool, req.authUser!.id, id.parse(req.params.id)) } }); }
    catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid booking id") : e); }
  });
  return router;
}
