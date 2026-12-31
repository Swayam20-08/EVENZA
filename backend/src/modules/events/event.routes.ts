import { Router } from "express";
import { z } from "zod";
import type { Pool } from "pg";
import { authenticate, requireRole } from "../../middleware/authentication";
import { AppError } from "../../utils/app-error";
import { createEvent, deleteEvent, getEvent, listEvents, setEventStatus, updateEvent, type EventType } from "./event.service";

const eventTypes = ["MOVIE", "CONCERT", "COMEDY", "SPORTS", "THEATRE", "FESTIVAL", "OTHER"] as const;
const eventStatuses = ["DRAFT", "PUBLISHED", "ARCHIVED"] as const;
const idSchema = z.string().uuid();
const mediaReference = z.string().trim().min(1).max(500).nullable().optional();
const createEventSchema = z.object({
  categoryId: z.string().uuid(),
  title: z.string().trim().min(1).max(200),
  description: z.string().max(20_000).optional(),
  posterImageRef: mediaReference,
  bannerImageRef: mediaReference,
  language: z.string().trim().min(2).max(50),
  eventType: z.enum(eventTypes),
  ageRestriction: z.number().int().min(0).max(21).nullable().optional(),
  durationMinutes: z.number().int().positive().max(1000).nullable().optional(),
}).strict();
const updateEventSchema = createEventSchema.partial().strict().refine((value) => Object.keys(value).length > 0);
const filtersSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(200).optional(),
  categoryId: z.string().uuid().optional(),
  language: z.string().trim().min(2).max(50).optional(),
  eventType: z.enum(eventTypes).optional(),
  sort: z.enum(["newest", "oldest", "title"]).default("newest"),
  status: z.enum(eventStatuses).optional(),
}).strict();

export function createEventRouter(pool: Pool): Router {
  const router = Router();
  const admin = [authenticate(pool), requireRole("ADMIN")];

  router.get("/", async (request, response, next) => {
    try {
      const filters = filtersSchema.omit({ status: true }).parse(request.query);
      response.json({ data: await listEvents(pool, filters) });
    } catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid event filters") : error); }
  });

  router.get("/admin", ...admin, async (request, response, next) => {
    try { response.json({ data: await listEvents(pool, filtersSchema.parse(request.query), true) }); }
    catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid event filters") : error); }
  });
  router.get("/admin/:id", ...admin, async (request, response, next) => {
    try { response.json({ data: { event: await getEvent(pool, idSchema.parse(request.params.id), true) } }); }
    catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid event id") : error); }
  });
  router.get("/:id", async (request, response, next) => {
    try { response.json({ data: { event: await getEvent(pool, idSchema.parse(request.params.id)) } }); }
    catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid event id") : error); }
  });

  router.post("/", ...admin, async (request, response, next) => {
    try { response.status(201).json({ data: { event: await createEvent(pool, createEventSchema.parse(request.body)) } }); }
    catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid event details") : error); }
  });
  router.patch("/:id", ...admin, async (request, response, next) => {
    try {
      const id = idSchema.parse(request.params.id);
      response.json({ data: { event: await updateEvent(pool, id, updateEventSchema.parse(request.body)) } });
    } catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid event details") : error); }
  });
  router.patch("/:id/publish", ...admin, async (request, response, next) => {
    try { response.json({ data: { event: await setEventStatus(pool, idSchema.parse(request.params.id), "PUBLISHED") } }); }
    catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid event id") : error); }
  });
  router.patch("/:id/unpublish", ...admin, async (request, response, next) => {
    try { response.json({ data: { event: await setEventStatus(pool, idSchema.parse(request.params.id), "DRAFT") } }); }
    catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid event id") : error); }
  });
  router.delete("/:id", ...admin, async (request, response, next) => {
    try { await deleteEvent(pool, idSchema.parse(request.params.id)); response.status(204).end(); }
    catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid event id") : error); }
  });

  return router;
}
