import { Router } from "express";
import { z } from "zod";
import type { Pool } from "pg";
import { authenticate, requireRole } from "../../middleware/authentication";
import { rateLimit } from "express-rate-limit";
import { AppError } from "../../utils/app-error";
import { cancelShow, createShow, getShow, listShows, updateShowTime } from "./show.service";
import { holdSeats, listShowAvailability, releaseHold } from "../bookings/booking.service";

const id = z.string().uuid();
const date = z.string().datetime({ offset: true });
const price = z.string().regex(/^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/, "Price must be a non-negative decimal with at most two places");
const filters = z.object({ eventId: id.optional(), cityId: id.optional(), from: date.optional(), to: date.optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) }).strict();
const createSchema = z.object({ eventId: id, hallId: id, startsAt: date, endsAt: date, prices: z.array(z.object({ seatCategoryId: id, price }).strict()).min(1).max(50) }).strict().refine((v) => Date.parse(v.endsAt) > Date.parse(v.startsAt), { message: "Show end must be after start" });
const updateSchema = z.object({ startsAt: date.optional(), endsAt: date.optional() }).strict().refine((v) => Object.keys(v).length > 0);
const holdSchema = z.object({ seatIds: z.array(id).min(1).max(10).refine((ids) => new Set(ids).size === ids.length, "Seat ids must be unique") }).strict();
const keySchema = z.string().trim().min(8).max(128).regex(/^[A-Za-z0-9._:-]+$/);
const holdLimiter = rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: true, legacyHeaders: false });

export function createShowRouter(pool: Pool): Router {
  const router = Router();
  const admin = [authenticate(pool), requireRole("ADMIN")];
  router.get("/", async (req, res, next) => {
    try { const input = filters.parse(req.query); res.json({ data: { shows: await listShows(pool, input) } }); }
    catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid show filters") : e); }
  });
  router.get("/admin", ...admin, async (req, res, next) => {
    try { const input = filters.parse(req.query); res.json({ data: { shows: await listShows(pool, input, true) } }); }
    catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid show filters") : e); }
  });
  router.get("/:id/seats", async (req, res, next) => {
    try { const showId = id.parse(req.params.id); res.json({ data: { seats: await listShowAvailability(pool, showId) } }); }
    catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid show id") : e); }
  });
  router.post("/:id/holds", authenticate(pool), holdLimiter, async (req, res, next) => {
    try {
      const showId = id.parse(req.params.id);
      const input = holdSchema.parse(req.body);
      const key = keySchema.parse(req.header("Idempotency-Key"));
      res.status(201).json({ data: { hold: await holdSeats(pool, req.authUser!.id, showId, input.seatIds, key) } });
    } catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid seat hold request") : e); }
  });
  router.delete("/holds/:holdId", authenticate(pool), holdLimiter, async (req, res, next) => {
    try { res.json({ data: { hold: await releaseHold(pool, req.authUser!.id, id.parse(req.params.holdId)) } }); }
    catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid hold id") : e); }
  });
  router.get("/admin/:id", ...admin, async (req, res, next) => {
    try { res.json({ data: { show: await getShow(pool, id.parse(req.params.id), true) } }); }
    catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid show id") : e); }
  });
  router.get("/:id", async (req, res, next) => {
    try { res.json({ data: { show: await getShow(pool, id.parse(req.params.id)) } }); }
    catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid show id") : e); }
  });
  router.post("/", ...admin, async (req, res, next) => {
    try { res.status(201).json({ data: { show: await createShow(pool, createSchema.parse(req.body)) } }); }
    catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid show details") : e); }
  });
  router.patch("/:id", ...admin, async (req, res, next) => {
    try { res.json({ data: { show: await updateShowTime(pool, id.parse(req.params.id), updateSchema.parse(req.body)) } }); }
    catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid show update") : e); }
  });
  router.post("/:id/cancel", ...admin, async (req, res, next) => {
    try { res.json({ data: { show: await cancelShow(pool, id.parse(req.params.id)) } }); }
    catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid show id") : e); }
  });
  return router;
}
