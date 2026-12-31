import { Router } from "express";
import { z } from "zod";
import type { Pool } from "pg";
import { authenticate, requireRole } from "../../middleware/authentication";
import { AppError } from "../../utils/app-error";
import { createSeatCategory, listSeatCategories, updateSeatCategory } from "./seat-category.service";

const idSchema = z.string().uuid();
const createSchema = z.object({ code: z.string().trim().regex(/^[A-Za-z][A-Za-z0-9_]{1,39}$/), name: z.string().trim().min(1).max(80), description: z.string().max(1000).optional(), displayOrder: z.number().int().min(0).default(0) }).strict();
const updateSchema = createSchema.partial().extend({ isActive: z.boolean().optional() }).strict().refine((value) => Object.keys(value).length > 0);

export function createSeatCategoryRouter(pool: Pool): Router {
  const router = Router();
  router.get("/", async (_request, response, next) => {
    try { response.json({ data: { categories: await listSeatCategories(pool) } }); } catch (error) { next(error); }
  });
  router.get("/admin", authenticate(pool), requireRole("ADMIN"), async (_request, response, next) => {
    try { response.json({ data: { categories: await listSeatCategories(pool, true) } }); } catch (error) { next(error); }
  });
  router.post("/", authenticate(pool), requireRole("ADMIN"), async (request, response, next) => {
    try { response.status(201).json({ data: { category: await createSeatCategory(pool, createSchema.parse(request.body)) } }); }
    catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid seat category") : error); }
  });
  router.patch("/:id", authenticate(pool), requireRole("ADMIN"), async (request, response, next) => {
    try { response.json({ data: { category: await updateSeatCategory(pool, idSchema.parse(request.params.id), updateSchema.parse(request.body)) } }); }
    catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid seat category") : error); }
  });
  return router;
}
