import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { Pool } from "pg";
import { authenticate, requireRole } from "../../middleware/authentication";
import { AppError } from "../../utils/app-error";
import { getTicketQr, listTickets, verifyTicket } from "./ticket.service";

const id = z.string().uuid();
const verifySchema = z.object({ qrPayload: z.string().min(1).max(256), markUsed: z.boolean().default(true) }).strict();
const limiter = rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false });

export function createTicketRouter(pool: Pool): Router {
  const router = Router();
  router.get("/", authenticate(pool), async (req, res, next) => {
    try { res.json({ data: { tickets: await listTickets(pool, req.authUser!.id) } }); } catch (e) { next(e); }
  });
  router.get("/:id/qr", authenticate(pool), async (req, res, next) => {
    try { res.json({ data: await getTicketQr(pool, id.parse(req.params.id), req.authUser!.id) }); }
    catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid ticket id") : e); }
  });
  router.post("/verify", authenticate(pool), requireRole("ADMIN"), limiter, async (req, res, next) => {
    try { const input = verifySchema.parse(req.body); res.json({ data: await verifyTicket(pool, input.qrPayload, input.markUsed) }); }
    catch (e) { next(e instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid ticket verification request") : e); }
  });
  return router;
}
