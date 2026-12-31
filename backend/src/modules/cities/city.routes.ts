import { Router } from "express";
import { z } from "zod";
import type { Pool } from "pg";
import { authenticate, requireRole } from "../../middleware/authentication";
import { AppError } from "../../utils/app-error";
import { createCity, listCities, updateCity } from "./city.service";

function validTimezone(value: string): boolean {
  try { new Intl.DateTimeFormat("en-US", { timeZone: value }); return true; } catch { return false; }
}

const createSchema = z.object({
  name: z.string().trim().min(1).max(120), state: z.string().trim().min(1).max(120),
  countryCode: z.string().trim().regex(/^[A-Za-z]{2}$/).default("IN"),
  timezone: z.string().trim().min(1).max(100).refine(validTimezone, "Timezone must be a valid IANA timezone"),
}).strict();
const updateSchema = createSchema.partial().extend({ isActive: z.boolean().optional() }).strict().refine((value) => Object.keys(value).length > 0);
const idSchema = z.string().uuid();

export function createCityRouter(pool: Pool): Router {
  const router = Router();
  router.get("/", async (_request, response, next) => {
    try { response.json({ data: { cities: await listCities(pool) } }); } catch (error) { next(error); }
  });
  router.get("/admin", authenticate(pool), requireRole("ADMIN"), async (_request, response, next) => {
    try { response.json({ data: { cities: await listCities(pool, true) } }); } catch (error) { next(error); }
  });
  router.post("/", authenticate(pool), requireRole("ADMIN"), async (request, response, next) => {
    try { response.status(201).json({ data: { city: await createCity(pool, createSchema.parse(request.body)) } }); }
    catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid city details") : error); }
  });
  router.patch("/:id", authenticate(pool), requireRole("ADMIN"), async (request, response, next) => {
    try { response.json({ data: { city: await updateCity(pool, idSchema.parse(request.params.id), updateSchema.parse(request.body)) } }); }
    catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid city details") : error); }
  });
  return router;
}
