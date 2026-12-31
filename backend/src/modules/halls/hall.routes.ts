import { Router } from "express";
import { z } from "zod";
import type { Pool } from "pg";
import { authenticate, requireRole } from "../../middleware/authentication";
import { AppError } from "../../utils/app-error";
import { createHall, createHallRow, createSeats, getHallLayout, listHalls, updateHall, updateHallRow, updateSeat } from "./hall.service";

const id = z.string().uuid();
const hallTypes = ["SCREEN", "AUDITORIUM", "ARENA", "THEATRE", "OTHER"] as const;
const createHallSchema = z.object({ venueId: id, name: z.string().trim().min(1).max(120), hallType: z.enum(hallTypes), description: z.string().max(5000).optional() }).strict();
const updateHallSchema = z.object({ name: z.string().trim().min(1).max(120).optional(), hallType: z.enum(hallTypes).optional(), description: z.string().max(5000).optional(), status: z.enum(["ACTIVE", "INACTIVE"]).optional() }).strict().refine((x) => Object.keys(x).length > 0);
const rowSchema = z.object({ label: z.string().trim().min(1).max(20), displayOrder: z.number().int().min(0), isActive: z.boolean().optional() }).strict();
const updateRowSchema = rowSchema.partial().strict().refine((x) => Object.keys(x).length > 0);
const seatsSchema = z.object({ seats: z.array(z.object({ hallRowId: id, seatCategoryId: id, seatNumber: z.number().int().positive(), seatLabel: z.string().trim().min(1).max(30), columnOrder: z.number().int().min(0) }).strict()).min(1).max(300) }).strict();
const updateSeatSchema = z.object({ seatCategoryId: id.optional(), seatNumber: z.number().int().positive().optional(), seatLabel: z.string().trim().min(1).max(30).optional(), columnOrder: z.number().int().min(0).optional(), isActive: z.boolean().optional() }).strict().refine((x) => Object.keys(x).length > 0);

export function createHallRouter(pool: Pool): Router {
  const router = Router();
  const admin = [authenticate(pool), requireRole("ADMIN")];
  router.get("/venues/:venueId/halls", async (req, res, next) => {
    try { res.json({ data: { halls: await listHalls(pool, id.parse(req.params.venueId)) } }); }
    catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid venue id") : e); }
  });
  router.get("/:id/layout", async (req, res, next) => {
    try { res.json({ data: await getHallLayout(pool, id.parse(req.params.id)) }); }
    catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid hall id") : e); }
  });
  router.post("/venues/:venueId/halls", ...admin, async (req, res, next) => {
    try { res.status(201).json({ data: { hall: await createHall(pool, createHallSchema.parse({ ...req.body, venueId: req.params.venueId })) } }); }
    catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid hall details") : e); }
  });
  router.patch("/:id", ...admin, async (req, res, next) => {
    try { res.json({ data: { hall: await updateHall(pool, id.parse(req.params.id), updateHallSchema.parse(req.body)) } }); }
    catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid hall details") : e); }
  });
  router.post("/:id/rows", ...admin, async (req, res, next) => {
    try { res.status(201).json({ data: { row: await createHallRow(pool, id.parse(req.params.id), rowSchema.parse(req.body)) } }); }
    catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid seat row") : e); }
  });
  router.patch("/:id/rows/:rowId", ...admin, async (req, res, next) => {
    try { res.json({ data: { row: await updateHallRow(pool, id.parse(req.params.id), id.parse(req.params.rowId), updateRowSchema.parse(req.body)) } }); }
    catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid seat row") : e); }
  });
  router.post("/:id/seats", ...admin, async (req, res, next) => {
    try { res.status(201).json({ data: { seats: await createSeats(pool, id.parse(req.params.id), seatsSchema.parse(req.body).seats) } }); }
    catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid seats") : e); }
  });
  router.patch("/seats/:id", ...admin, async (req, res, next) => {
    try { res.json({ data: { seat: await updateSeat(pool, id.parse(req.params.id), updateSeatSchema.parse(req.body)) } }); }
    catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid seat") : e); }
  });
  return router;
}
