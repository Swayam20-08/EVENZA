import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { Pool } from "pg";
import { env } from "../config/env";
import { AppError } from "../utils/app-error";
import type { AuthenticatedUser } from "../types/auth";

export function authenticate(pool: Pool) {
  return async (request: Request, _response: Response, next: NextFunction): Promise<void> => {
    try {
      const authorization = request.header("authorization");
      if (!authorization?.startsWith("Bearer ")) throw new AppError(401, "AUTH_REQUIRED", "Authentication required");
      const token = authorization.slice("Bearer ".length);
      let subject: string;
      try {
        const payload = jwt.verify(token, env.jwtAccessSecret, { issuer: "evenza-api", audience: "evenza-client" });
        if (typeof payload === "string" || typeof payload.sub !== "string") throw new Error("Invalid subject");
        subject = payload.sub;
      } catch {
        throw new AppError(401, "ACCESS_TOKEN_INVALID", "Access token is invalid or expired");
      }

      const result = await pool.query<AuthenticatedUser>(
        `SELECT id, full_name AS "fullName", email, role
         FROM users WHERE id = $1 AND status = 'ACTIVE'`,
        [subject],
      );
      const user = result.rows[0];
      if (!user) throw new AppError(401, "ACCOUNT_UNAVAILABLE", "Account is unavailable");
      request.authUser = user;
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function requireRole(...allowedRoles: Array<AuthenticatedUser["role"]>) {
  return (request: Request, _response: Response, next: NextFunction): void => {
    if (!request.authUser) {
      next(new AppError(401, "AUTH_REQUIRED", "Authentication required"));
      return;
    }
    if (!allowedRoles.includes(request.authUser.role)) {
      next(new AppError(403, "FORBIDDEN", "You do not have permission to perform this action"));
      return;
    }
    next();
  };
}
