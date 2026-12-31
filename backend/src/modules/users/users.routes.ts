import { Router } from "express";
import { z } from "zod";
import type { Pool } from "pg";
import { authenticate, requireRole } from "../../middleware/authentication";
import { AppError } from "../../utils/app-error";
import { withTransaction } from "../../utils/transactions";
import { toPublicUser, type UserRow } from "./user.types";

const updateProfileSchema = z.object({ fullName: z.string().trim().min(1).max(120) }).strict();
const adminFilter = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25), search: z.string().trim().max(120).optional(), status: z.enum(["ACTIVE", "DISABLED"]).optional() }).strict();

export function createUsersRouter(pool: Pool): Router {
  const router = Router();
  router.use(authenticate(pool));

  router.get("/me", async (request, response, next) => {
    try {
      const result = await pool.query<UserRow>(
        `SELECT id, full_name, email, role, status, created_at
         FROM users WHERE id = $1 AND status = 'ACTIVE'`,
        [request.authUser!.id],
      );
      const user = result.rows[0];
      if (!user) throw new AppError(404, "USER_NOT_FOUND", "User was not found");
      response.json({ data: { user: toPublicUser(user) } });
    } catch (error) { next(error); }
  });

  router.patch("/me", async (request, response, next) => {
    try {
      const input = updateProfileSchema.parse(request.body);
      const result = await pool.query<UserRow>(
        `UPDATE users SET full_name = $2
         WHERE id = $1 AND status = 'ACTIVE'
         RETURNING id, full_name, email, role, status, created_at`,
        [request.authUser!.id, input.fullName],
      );
      const user = result.rows[0];
      if (!user) throw new AppError(404, "USER_NOT_FOUND", "User was not found");
      response.json({ data: { user: toPublicUser(user) } });
    } catch (error) {
      next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid profile details") : error);
    }
  });

  router.get("/admin", requireRole("ADMIN"), async (request, response, next) => {
    try {
      const input = adminFilter.parse(request.query);
      const values: unknown[] = [];
      const where: string[] = ["role='CUSTOMER'"];
      if (input.status) { values.push(input.status); where.push(`status=$${values.length}`); }
      if (input.search) { values.push(`%${input.search}%`); where.push(`(email ILIKE $${values.length} OR full_name ILIKE $${values.length})`); }
      values.push(input.pageSize, (input.page - 1) * input.pageSize);
      const result = await pool.query(`SELECT id,full_name,email,status,created_at FROM users WHERE ${where.join(" AND ")}
        ORDER BY created_at DESC,id LIMIT $${values.length - 1} OFFSET $${values.length}`, values);
      response.json({ data: { customers: result.rows.map((row) => ({ id: row.id, fullName: row.full_name, email: row.email, status: row.status, createdAt: row.created_at.toISOString() })) } });
    } catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid customer filters") : error); }
  });

  router.patch("/admin/:id/status", requireRole("ADMIN"), async (request, response, next) => {
    try {
      const userId = z.string().uuid().parse(request.params.id);
      const input = z.object({ status: z.enum(["ACTIVE", "DISABLED"]) }).strict().parse(request.body);
      const result = await withTransaction(pool, async (client) => {
        const updated = await client.query(`UPDATE users SET status=$2 WHERE id=$1 AND role='CUSTOMER'
          RETURNING id,full_name,email,status,created_at`, [userId, input.status]);
        const user = updated.rows[0];
        if (!user) throw new AppError(404, "CUSTOMER_NOT_FOUND", "Customer was not found");
        if (input.status === "DISABLED") await client.query("UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL", [userId]);
        return user;
      });
      response.json({ data: { customer: { id: result.id, fullName: result.full_name, email: result.email, status: result.status, createdAt: result.created_at.toISOString() } } });
    } catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid customer status update") : error); }
  });

  return router;
}
