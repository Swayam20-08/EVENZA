import { randomUUID } from "node:crypto";
import argon2 from "argon2";
import type { Pool, PoolClient } from "pg";
import { describe, expect, it, vi } from "vitest";
import { changePassword, createPasswordReset, login, register, resetPassword, revokeRefreshToken, rotateRefreshToken } from "../src/modules/auth/auth.service";

function makePool(queryImplementation: (sql: string, values?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>>; rowCount?: number | null }>): Pool {
  const query = vi.fn(queryImplementation);
  return { query } as unknown as Pool;
}

describe("authentication service", () => {
  it("stores an Argon2id hash and returns only a safe profile", async () => {
    const userId = randomUUID();
    const query = vi.fn(async (sql: string, values?: unknown[]) => {
      if (sql.includes("INSERT INTO users")) {
        return { rows: [{ id: userId, full_name: "Test Customer", email: "test@example.com", role: "CUSTOMER", status: "ACTIVE", created_at: new Date() }] };
      }
      if (sql.includes("INSERT INTO refresh_tokens")) return { rows: [] };
      throw new Error("Unexpected query");
    });
    const result = await register({ query } as unknown as Pool, {
      fullName: "Test Customer",
      email: " TEST@example.com ",
      password: "correct horse battery staple",
    });

    const passwordHash = query.mock.calls[0]?.[1]?.[2];
    expect(typeof passwordHash).toBe("string");
    expect(passwordHash).not.toBe("correct horse battery staple");
    expect(await argon2.verify(passwordHash as string, "correct horse battery staple")).toBe(true);
    expect(result.user).not.toHaveProperty("password_hash");
    expect(JSON.stringify(result.user)).not.toContain("correct horse battery staple");
    expect(result.refreshToken).toBeTruthy();
  });

  it("does not disclose whether an email exists during invalid login", async () => {
    const pool = makePool(async () => ({ rows: [] }));
    await expect(login(pool, "missing@example.com", "wrong-password-value")).rejects.toMatchObject({
      status: 401,
      code: "INVALID_CREDENTIALS",
    });
  });

  it("rejects duplicate registration without leaking database details", async () => {
    const pool = makePool(async () => { throw Object.assign(new Error("unique violation"), { code: "23505" }); });
    await expect(register(pool, { fullName: "Another Customer", email: "test@example.com", password: "correct horse battery staple" }))
      .rejects.toMatchObject({ status: 409, code: "EMAIL_EXISTS" });
  });

  it("rotates refresh tokens and stores only the replacement hash", async () => {
    const token = "old-secret-refresh-token";
    const userId = randomUUID();
    const familyId = randomUUID();
    const query = vi.fn(async (sql: string, values?: unknown[]) => {
      if (sql.includes("SELECT rt.id AS token_id")) {
        return { rows: [{
          token_id: randomUUID(), family_id: familyId, expires_at: new Date(Date.now() + 60_000), revoked_at: null,
          id: userId, full_name: "Test Customer", email: "test@example.com", password_hash: "not-returned",
          role: "CUSTOMER", status: "ACTIVE", created_at: new Date(),
        }] };
      }
      return { rows: [], rowCount: 1 };
    });
    const client = { query, release: vi.fn() } as unknown as PoolClient;
    const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pool;

    const result = await rotateRefreshToken(pool, token);
    const insertCall = query.mock.calls.find(([sql]) => sql.includes("INSERT INTO refresh_tokens"));
    const replacementHash = insertCall?.[1]?.[3];
    expect(result.refreshToken).not.toBe(token);
    expect(replacementHash).toMatch(/^[a-f0-9]{64}$/);
    expect(replacementHash).not.toBe(result.refreshToken);
    expect(query.mock.calls.some(([, values]) => values?.includes(token))).toBe(false);
    expect(client.release).toHaveBeenCalledOnce();
  });

  it("revokes a refresh token by hash and never queries with its raw value", async () => {
    const token = "private-refresh-value";
    const pool = makePool(async () => ({ rows: [] }));
    await revokeRefreshToken(pool, token);
    const query = vi.mocked(pool.query);
    const stored = query.mock.calls[0]?.[1]?.[0];
    expect(stored).toMatch(/^[a-f0-9]{64}$/);
    expect(stored).not.toBe(token);
  });

  it("creates locally deliverable reset tokens but stores only their hashes", async () => {
    const userId = randomUUID();
    const poolQuery = vi.fn(async () => ({ rows: [{ id: userId }] }));
    const transactionQuery = vi.fn(async (_sql: string, _values?: unknown[]) => ({ rows: [] }));
    const client = { query: transactionQuery, release: vi.fn() } as unknown as PoolClient;
    const pool = { query: poolQuery, connect: vi.fn().mockResolvedValue(client) } as unknown as Pool;
    const token = await createPasswordReset(pool, "test@example.com");

    const storedHash = transactionQuery.mock.calls.find(([sql]) => sql.includes("INSERT INTO password_reset_tokens"))?.[1]?.[1];
    expect(token).toBeTruthy();
    expect(storedHash).toMatch(/^[a-f0-9]{64}$/);
    expect(storedHash).not.toBe(token);
  });

  it("replaces the password hash and revokes sessions during password change", async () => {
    const userId = randomUUID();
    const previousHash = await argon2.hash("previous-password-value");
    const rootQuery = vi.fn(async () => ({ rows: [{ password_hash: previousHash }] }));
    const transactionQuery = vi.fn(async (_sql: string, _values?: unknown[]) => ({ rows: [], rowCount: 1 }));
    const client = { query: transactionQuery, release: vi.fn() } as unknown as PoolClient;
    const pool = { query: rootQuery, connect: vi.fn().mockResolvedValue(client) } as unknown as Pool;

    await changePassword(pool, userId, "previous-password-value", "new-password-value-123");
    const updateValues = transactionQuery.mock.calls.find(([sql]) => sql.includes("UPDATE users SET password_hash"))?.[1];
    expect(await argon2.verify(updateValues?.[1] as string, "new-password-value-123")).toBe(true);
    expect(transactionQuery.mock.calls.some(([sql]) => sql.includes("UPDATE refresh_tokens"))).toBe(true);
  });

  it("consumes a reset token once and revokes existing refresh tokens", async () => {
    const userId = randomUUID();
    const resetId = randomUUID();
    let tokenUnused = true;
    const transactionQuery = vi.fn(async (sql: string, _values?: unknown[]) => {
      if (sql.includes("SELECT prt.id")) return { rows: tokenUnused ? [{ id: resetId, user_id: userId, status: "ACTIVE" }] : [] };
      if (sql.includes("UPDATE password_reset_tokens SET used_at = now() WHERE id")) tokenUnused = false;
      return { rows: [], rowCount: 1 };
    });
    const client = { query: transactionQuery, release: vi.fn() } as unknown as PoolClient;
    const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pool;

    await resetPassword(pool, "a-valid-reset-token-for-tests", "reset-password-value-456");
    await expect(resetPassword(pool, "a-valid-reset-token-for-tests", "another-password-value-789"))
      .rejects.toMatchObject({ status: 400, code: "RESET_TOKEN_INVALID" });
    expect(transactionQuery.mock.calls.some(([sql]) => sql.includes("UPDATE password_reset_tokens SET used_at"))).toBe(true);
    expect(transactionQuery.mock.calls.some(([sql]) => sql.includes("UPDATE refresh_tokens"))).toBe(true);
    expect(transactionQuery.mock.calls.filter(([sql]) => sql.includes("UPDATE users SET password_hash"))).toHaveLength(1);
    const updateValues = transactionQuery.mock.calls.find(([sql]) => sql.includes("UPDATE users SET password_hash"))?.[1];
    expect(await argon2.verify(updateValues?.[1] as string, "reset-password-value-456")).toBe(true);
  });

  it("revokes a refresh-token family if an old rotated token is reused", async () => {
    const familyId = randomUUID();
    const query = vi.fn(async (sql: string, _values?: unknown[]) => sql.includes("SELECT rt.id AS token_id")
      ? { rows: [{ token_id: randomUUID(), family_id: familyId, expires_at: new Date(Date.now() + 60_000), revoked_at: new Date(), id: randomUUID(), full_name: "Test", email: "test@example.com", password_hash: "unused", role: "CUSTOMER", status: "ACTIVE", created_at: new Date() }] }
      : { rows: [], rowCount: 1 });
    const client = { query, release: vi.fn() } as unknown as PoolClient;
    const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pool;

    await expect(rotateRefreshToken(pool, "reused-refresh-token")).rejects.toMatchObject({ status: 401 });
    expect(query.mock.calls.some(([sql, values]) => sql.includes("WHERE family_id = $1") && values?.[0] === familyId)).toBe(true);
  });
});
