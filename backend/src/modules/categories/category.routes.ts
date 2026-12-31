import { Router } from "express";
import { z } from "zod";
import type { Pool } from "pg";
import { authenticate, requireRole } from "../../middleware/authentication";
import { AppError } from "../../utils/app-error";
import { createCategory, deleteCategory, getCategory, listCategories, updateCategory } from "./category.service";

const categoryIdSchema = z.string().uuid();
const createSchema = z.object({ name: z.string().trim().min(1).max(80), description: z.string().trim().max(1000).nullable().optional() }).strict();
const updateSchema = z.object({ name: z.string().trim().min(1).max(80).optional(), description: z.string().trim().max(1000).nullable().optional() }).strict().refine((value) => Object.keys(value).length > 0);

export function createCategoryRouter(pool: Pool): Router {
  const router = Router();
  router.get("/", async (_request, response, next) => {
    try { response.json({ data: { categories: await listCategories(pool) } }); } catch (error) { next(error); }
  });
  router.get("/:id", async (request, response, next) => {
    try {
      const id = categoryIdSchema.parse(request.params.id);
      response.json({ data: { category: await getCategory(pool, id) } });
    } catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid category id") : error); }
  });

  router.post("/", authenticate(pool), requireRole("ADMIN"), async (request, response, next) => {
    try {
      response.status(201).json({ data: { category: await createCategory(pool, createSchema.parse(request.body)) } });
    } catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid category details") : error); }
  });
  router.patch("/:id", authenticate(pool), requireRole("ADMIN"), async (request, response, next) => {
    try {
      const id = categoryIdSchema.parse(request.params.id);
      response.json({ data: { category: await updateCategory(pool, id, updateSchema.parse(request.body)) } });
    } catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid category details") : error); }
  });
  router.delete("/:id", authenticate(pool), requireRole("ADMIN"), async (request, response, next) => {
    try {
      await deleteCategory(pool, categoryIdSchema.parse(request.params.id));
      response.status(204).end();
    } catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid category id") : error); }
  });
  return router;
}
