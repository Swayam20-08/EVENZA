import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import request from "supertest";
import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { env } from "../src/config/env";
import { createApp } from "../src/app";

function appWithQuery(queryImplementation: (sql: string, values?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>>; rowCount?: number | null }>) {
  const query = vi.fn(queryImplementation);
  const pool = { query } as unknown as Pool;
  return { app: createApp(async () => undefined, pool), query };
}

describe("authentication and user APIs", () => {
  it("registers a customer without returning its password hash or refresh token", async () => {
    const id = randomUUID();
    const { app, query } = appWithQuery(async (sql) => sql.includes("INSERT INTO users")
      ? { rows: [{ id, full_name: "Test Customer", email: "test@example.com", role: "CUSTOMER", status: "ACTIVE", created_at: new Date() }] }
      : { rows: [] });

    const response = await request(app).post("/api/v1/auth/register").send({
      fullName: "Test Customer", email: "TEST@example.com", password: "correct horse battery staple", role: "ADMIN",
    });

    expect(response.status).toBe(400);
    expect(query).not.toHaveBeenCalled();
    const valid = await request(app).post("/api/v1/auth/register").send({
      fullName: "Test Customer", email: "TEST@example.com", password: "correct horse battery staple",
    });
    expect(valid.status).toBe(201);
    expect(valid.body.data.user.role).toBe("CUSTOMER");
    expect(valid.body.data.user).not.toHaveProperty("password_hash");
    expect(valid.body.data).not.toHaveProperty("refreshToken");
    expect(valid.headers["set-cookie"]?.[0]).toContain("HttpOnly");
    expect(query.mock.calls.find(([sql]) => sql.includes("INSERT INTO users"))?.[1]?.[1]).toBe("test@example.com");
  });

  it("requires an active access token for profile access", async () => {
    const { app, query } = appWithQuery(async () => ({ rows: [] }));
    const response = await request(app).get("/api/v1/users/me");
    expect(response.status).toBe(401);
    expect(query).not.toHaveBeenCalled();
  });

  it("allows profile updates but rejects role mass assignment", async () => {
    const id = randomUUID();
    const { app, query } = appWithQuery(async (sql) => {
      if (sql.includes("AS \"fullName\"")) return { rows: [{ id, fullName: "Test Customer", email: "test@example.com", role: "CUSTOMER" }] };
      if (sql.includes("UPDATE users SET full_name")) {
        return { rows: [{ id, full_name: "Updated Name", email: "test@example.com", role: "CUSTOMER", status: "ACTIVE", created_at: new Date() }] };
      }
      return { rows: [] };
    });
    const token = jwt.sign({}, env.jwtAccessSecret, { subject: id, issuer: "evenza-api", audience: "evenza-client", expiresIn: 60 });
    const invalid = await request(app).patch("/api/v1/users/me").set("Authorization", `Bearer ${token}`).send({ fullName: "Updated Name", role: "ADMIN" });
    expect(invalid.status).toBe(400);
    expect(query).toHaveBeenCalledOnce();

    const updated = await request(app).patch("/api/v1/users/me").set("Authorization", `Bearer ${token}`).send({ fullName: "Updated Name" });
    expect(updated.status).toBe(200);
    expect(updated.body.data.user.fullName).toBe("Updated Name");
    expect(updated.body.data.user).not.toHaveProperty("password_hash");
  });

  it("blocks a customer from admin category routes", async () => {
    const id = randomUUID();
    const { app, query } = appWithQuery(async (sql) => sql.includes("FROM users WHERE id")
      ? { rows: [{ id, fullName: "Test Customer", email: "test@example.com", role: "CUSTOMER" }] }
      : { rows: [] });
    const token = jwt.sign({ role: "CUSTOMER" }, env.jwtAccessSecret, {
      subject: id, issuer: "evenza-api", audience: "evenza-client", expiresIn: 60,
    });

    const response = await request(app).post("/api/v1/categories")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Concerts" });
    expect(response.status).toBe(403);
    expect(query).toHaveBeenCalledOnce();
  });
});
