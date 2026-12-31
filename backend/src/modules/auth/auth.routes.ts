import { Router, type CookieOptions } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { Pool } from "pg";
import { env } from "../../config/env";
import { authenticate } from "../../middleware/authentication";
import { AppError } from "../../utils/app-error";
import { changePassword, createPasswordReset, login, register, resetPassword, revokeRefreshToken, rotateRefreshToken } from "./auth.service";

const refreshCookieName = "evenza_refresh";
const refreshCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: env.nodeEnv === "production",
  sameSite: "strict",
  path: "/api/v1/auth",
  maxAge: env.refreshTokenTtlDays * 24 * 60 * 60 * 1000,
};

const credentialsSchema = z.object({
  email: z.string().trim().email().max(320).transform((value) => value.toLowerCase()),
  password: z.string().min(10).max(128),
}).strict();
const registrationSchema = credentialsSchema.extend({ fullName: z.string().trim().min(1).max(120) }).strict();
const resetSchema = z.object({ token: z.string().min(32).max(128), newPassword: z.string().min(10).max(128) }).strict();

const rateLimitResponse = (_request: unknown, response: { status: (code: number) => { json: (body: unknown) => void } }) => {
  response.status(429).json({ error: { code: "RATE_LIMITED", message: "Too many attempts; try again later" } });
};
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: true, legacyHeaders: false, handler: rateLimitResponse });
const resetLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false, handler: rateLimitResponse });

export function createAuthRouter(pool: Pool): Router {
  const router = Router();

  router.post("/register", authLimiter, async (request, response, next) => {
    try {
      const input = registrationSchema.parse(request.body);
      const result = await register(pool, input);
      response.cookie(refreshCookieName, result.refreshToken, refreshCookieOptions);
      response.status(201).json({ data: { user: result.user, accessToken: result.accessToken } });
    } catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid registration details") : error); }
  });

  router.post("/login", authLimiter, async (request, response, next) => {
    try {
      const input = credentialsSchema.parse(request.body);
      const result = await login(pool, input.email, input.password);
      response.cookie(refreshCookieName, result.refreshToken, refreshCookieOptions);
      response.json({ data: { user: result.user, accessToken: result.accessToken } });
    } catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid login details") : error); }
  });

  router.post("/refresh", authLimiter, async (request, response, next) => {
    try {
      const token = request.cookies?.[refreshCookieName] as string | undefined;
      if (!token) throw new AppError(401, "REFRESH_REQUIRED", "Refresh token is required");
      const result = await rotateRefreshToken(pool, token);
      response.cookie(refreshCookieName, result.refreshToken, refreshCookieOptions);
      response.json({ data: { user: result.user, accessToken: result.accessToken } });
    } catch (error) { next(error); }
  });

  router.post("/logout", async (request, response, next) => {
    try {
      await revokeRefreshToken(pool, request.cookies?.[refreshCookieName] as string | undefined);
      response.clearCookie(refreshCookieName, refreshCookieOptions);
      response.status(204).end();
    } catch (error) { next(error); }
  });

  router.post("/password/forgot", resetLimiter, async (request, response, next) => {
    try {
      const { email } = z.object({ email: z.string().trim().email().max(320) }).strict().parse(request.body);
      const token = await createPasswordReset(pool, email.toLowerCase());
      response.status(202).json({
        data: {
          message: "If an active account exists, password reset instructions are available.",
          ...(token && env.nodeEnv !== "production" ? { devResetToken: token } : {}),
        },
      });
    } catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid email address") : error); }
  });

  router.post("/password/reset", resetLimiter, async (request, response, next) => {
    try {
      const input = resetSchema.parse(request.body);
      await resetPassword(pool, input.token, input.newPassword);
      response.status(204).end();
    } catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid password reset details") : error); }
  });

  router.post("/password/change", authLimiter, authenticate(pool), async (request, response, next) => {
    try {
      const input = z.object({ currentPassword: z.string().min(1).max(128), newPassword: z.string().min(10).max(128) }).strict().parse(request.body);
      await changePassword(pool, request.authUser!.id, input.currentPassword, input.newPassword);
      response.status(204).end();
    } catch (error) { next(error instanceof z.ZodError ? new AppError(400, "VALIDATION_ERROR", "Invalid password change details") : error); }
  });

  return router;
}
