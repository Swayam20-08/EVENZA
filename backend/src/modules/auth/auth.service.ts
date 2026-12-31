import { randomBytes, randomUUID, createHash } from "node:crypto";
import argon2 from "argon2";
import jwt from "jsonwebtoken";
import type { Pool } from "pg";
import { env } from "../../config/env";
import { AppError } from "../../utils/app-error";
import { withTransaction } from "../../utils/transactions";
import { toPublicUser, type PublicUser, type UserRow } from "../users/user.types";

interface LoginRow extends UserRow {
  password_hash: string;
}

interface RefreshRow extends LoginRow {
  token_id: string;
  family_id: string;
  expires_at: Date;
  revoked_at: Date | null;
}

export interface AuthResult {
  accessToken: string;
  refreshToken: string;
  user: PublicUser;
}

const refreshTokenLifetimeMs = env.refreshTokenTtlDays * 24 * 60 * 60 * 1000;

function hashOpaqueToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function createAccessToken(user: PublicUser): string {
  return jwt.sign({ role: user.role }, env.jwtAccessSecret, {
    subject: user.id,
    issuer: "evenza-api",
    audience: "evenza-client",
    expiresIn: env.accessTokenTtlSeconds,
  });
}

function newOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

async function createRefreshToken(pool: Pool, user: PublicUser): Promise<string> {
  const token = newOpaqueToken();
  await pool.query(
    `INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at)
     VALUES ($1, $2, $3, $4)`,
    [user.id, randomUUID(), hashOpaqueToken(token), new Date(Date.now() + refreshTokenLifetimeMs)],
  );
  return token;
}

async function issueTokens(pool: Pool, row: UserRow): Promise<AuthResult> {
  const user = toPublicUser(row);
  const refreshToken = await createRefreshToken(pool, user);
  return { accessToken: createAccessToken(user), refreshToken, user };
}

export async function register(pool: Pool, input: { fullName: string; email: string; password: string }): Promise<AuthResult> {
  const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 });
  let result;
  try {
    result = await pool.query<UserRow>(
      `INSERT INTO users (full_name, email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, full_name, email, role, status, created_at`,
      [input.fullName, input.email.trim().toLowerCase(), passwordHash],
    );
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
      throw new AppError(409, "EMAIL_EXISTS", "An account with this email already exists");
    }
    throw error;
  }
  const user = result.rows[0];
  if (!user) throw new AppError(500, "REGISTRATION_FAILED", "Unable to create account");
  return issueTokens(pool, user);
}

export async function login(pool: Pool, email: string, password: string): Promise<AuthResult> {
  const result = await pool.query<LoginRow>(
    `SELECT id, full_name, email, password_hash, role, status, created_at
     FROM users WHERE lower(email) = lower($1)`,
     [email.trim()],
  );
  const row = result.rows[0];
  const valid = row ? await argon2.verify(row.password_hash, password) : false;
  if (!row || !valid) throw new AppError(401, "INVALID_CREDENTIALS", "Email or password is incorrect");
  if (row.status !== "ACTIVE") throw new AppError(403, "ACCOUNT_DISABLED", "This account is disabled");
  return issueTokens(pool, row);
}

export async function rotateRefreshToken(pool: Pool, token: string): Promise<AuthResult> {
  const tokenHash = hashOpaqueToken(token);
  const replacement = newOpaqueToken();
  const replacementId = randomUUID();
  const result = await withTransaction(pool, async (client) => {
    const selected = await client.query<RefreshRow>(
      `SELECT rt.id AS token_id, rt.family_id, rt.expires_at, rt.revoked_at,
              u.id, u.full_name, u.email, u.password_hash, u.role, u.status, u.created_at
       FROM refresh_tokens rt JOIN users u ON u.id = rt.user_id
       WHERE rt.token_hash = $1
       FOR UPDATE OF rt`,
      [tokenHash],
    );
    const row = selected.rows[0];
    if (!row) return { invalid: true as const };
    if (row.revoked_at || row.expires_at <= new Date() || row.status !== "ACTIVE") {
      await client.query(
        "UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()) WHERE family_id = $1",
        [row.family_id],
      );
      return { invalid: true as const };
    }
    const nextExpiry = new Date(Date.now() + refreshTokenLifetimeMs);
    await client.query(
      `INSERT INTO refresh_tokens (id, user_id, family_id, token_hash, expires_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [replacementId, row.id, row.family_id, hashOpaqueToken(replacement), nextExpiry],
    );
    await client.query(
      `UPDATE refresh_tokens SET revoked_at = now(), replaced_by_id = $2
       WHERE id = $1 AND revoked_at IS NULL`,
      [row.token_id, replacementId],
    );
    return { invalid: false as const, user: toPublicUser(row), refreshToken: replacement };
  });
  if (result.invalid) throw new AppError(401, "INVALID_REFRESH_TOKEN", "Refresh token is invalid or expired");
  return { ...result, accessToken: createAccessToken(result.user) };
}

export async function revokeRefreshToken(pool: Pool, token: string | undefined): Promise<void> {
  if (!token) return;
  await pool.query(
    "UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()) WHERE token_hash = $1",
    [hashOpaqueToken(token)],
  );
}

export async function changePassword(pool: Pool, userId: string, currentPassword: string, newPassword: string): Promise<void> {
  const result = await pool.query<{ password_hash: string }>(
    "SELECT password_hash FROM users WHERE id = $1 AND status = 'ACTIVE'",
    [userId],
  );
  const currentHash = result.rows[0]?.password_hash;
  if (!currentHash || !(await argon2.verify(currentHash, currentPassword))) {
    throw new AppError(400, "CURRENT_PASSWORD_INVALID", "Current password is incorrect");
  }
  const nextHash = await argon2.hash(newPassword, { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 });
  await withTransaction(pool, async (client) => {
    const updated = await client.query(
      `UPDATE users SET password_hash = $2
       WHERE id = $1 AND password_hash = $3 AND status = 'ACTIVE'`,
      [userId, nextHash, currentHash],
    );
    if (updated.rowCount !== 1) throw new AppError(409, "PASSWORD_CHANGED", "Password changed concurrently; log in again");
    await client.query("UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()) WHERE user_id = $1", [userId]);
    await client.query("UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL", [userId]);
  });
}

export async function createPasswordReset(pool: Pool, email: string): Promise<string | undefined> {
  const userResult = await pool.query<{ id: string }>(
    "SELECT id FROM users WHERE lower(email) = lower($1) AND status = 'ACTIVE'",
    [email.trim()],
  );
  const userId = userResult.rows[0]?.id;
  if (!userId) return undefined;

  const token = newOpaqueToken();
  await withTransaction(pool, async (client) => {
    await client.query("UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL", [userId]);
    await client.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, now() + ($3::int * interval '1 minute'))`,
      [userId, hashOpaqueToken(token), env.passwordResetTtlMinutes],
    );
  });
  return token;
}

export async function resetPassword(pool: Pool, token: string, newPassword: string): Promise<void> {
  const passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 });
  await withTransaction(pool, async (client) => {
    const result = await client.query<{ id: string; user_id: string; status: string }>(
      `SELECT prt.id, prt.user_id, u.status
       FROM password_reset_tokens prt JOIN users u ON u.id = prt.user_id
       WHERE prt.token_hash = $1 AND prt.used_at IS NULL AND prt.expires_at > now()
       FOR UPDATE OF prt, u`,
      [hashOpaqueToken(token)],
    );
    const reset = result.rows[0];
    if (!reset || reset.status !== "ACTIVE") throw new AppError(400, "RESET_TOKEN_INVALID", "Password reset token is invalid or expired");
    await client.query("UPDATE users SET password_hash = $2 WHERE id = $1", [reset.user_id, passwordHash]);
    await client.query("UPDATE password_reset_tokens SET used_at = now() WHERE id = $1", [reset.id]);
    await client.query("UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()) WHERE user_id = $1", [reset.user_id]);
  });
}
