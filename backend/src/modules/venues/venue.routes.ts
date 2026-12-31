import { Router } from "express";
import { z } from "zod";
import type { Pool } from "pg";
import { authenticate, requireRole } from "../../middleware/authentication";
import { AppError } from "../../utils/app-error";
import { createVenue, getVenue, listVenues, updateVenue } from "./venue.service";

const idSchema = z.string().uuid();
const pageSchema = z.object({ cityId: idSchema.optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) }).strict();
const createSchema = z.object({
  cityId: idSchema,
  name: z.string().trim().min(1).max(160),
  addressLine1: z.string().trim().min(1).max(240),
  addressLine2: z.string().trim().max(240).nullable().optional(),
  locality: z.string().trim().max(120).nullable().optional(),
  postalCode: z.string().trim().min(1).max(20),
  description: z.string().max(5000).optional(),
  imageRef: z.string().trim().max(500).nullable().optional(),
}).strict();
const updateSchema = createSchema.partial().extend({ status: z.enum(["ACTIVE", "INACTIVE"]).optional() }).strict().refine((value) => Object.keys(value).length > 0);

export function createVenueRouter(pool: Pool): Router {
  const router = Router();
  router.get("/", async (request, response, next) => {
    try {
      const input = pageSchema.parse(request.query);
      response.json({ data: await listVenues(pool, input) });
    } catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid venue filters") : error); }
  });
  router.get("/:id", async (request, response, next) => {
    try { response.json({ data: { venue: await getVenue(pool, idSchema.parse(request.params.id)) } }); }
    catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid venue id") : error); }
  });
  router.get("/admin/:id", authenticate(pool), requireRole("ADMIN"), async (request, response, next) => {
    try { response.json({ data: { venue: await getVenue(pool, idSchema.parse(request.params.id), true) } }); }
    catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid venue id") : error); }
  });
  router.post("/", authenticate(pool), requireRole("ADMIN"), async (request, response, next) => {
    try { response.status(201).json({ data: { venue: await createVenue(pool, createSchema.parse(request.body)) } }); }
    catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid venue details") : error); }
  });
  router.patch("/:id", authenticate(pool), requireRole("ADMIN"), async (request, response, next) => {
    try { response.json({ data: { venue: await updateVenue(pool, idSchema.parse(request.params.id), updateSchema.parse(request.body)) } }); }
    catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid venue details") : error); }
  });
  return router;
}
