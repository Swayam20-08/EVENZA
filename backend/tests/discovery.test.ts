import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import request from "supertest";
import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { env } from "../src/config/env";
import { createApp } from "../src/app";
import { categorySlug, createCategory, deleteCategory } from "../src/modules/categories/category.service";
import { listEvents } from "../src/modules/events/event.service";

describe("category and event discovery services", () => {
  it("creates a normalized category slug using parameterized SQL", async () => {
    const id = randomUUID();
    const query = vi.fn(async (_sql: string, _values?: unknown[]) => ({ rows: [{ id, name: "Live Concerts", slug: "live-concerts", description: null, created_at: new Date(), updated_at: new Date() }] }));
    const category = await createCategory({ query } as unknown as Pool, { name: "Live Concerts" });
    expect(category.slug).toBe("live-concerts");
    expect(query.mock.calls[0]?.[0]).toContain("VALUES ($1, $2, $3)");
    expect(query.mock.calls[0]?.[1]).toEqual(["Live Concerts", "live-concerts", null]);
    expect(categorySlug("Théâtre & Arts")).toBe("theatre-arts");
  });

  it("protects categories that are referenced by events", async () => {
    const query = vi.fn(async () => { throw Object.assign(new Error("foreign key"), { code: "23503" }); });
    await expect(deleteCategory({ query } as unknown as Pool, randomUUID())).rejects.toMatchObject({
      status: 409,
      code: "CATEGORY_IN_USE",
    });
  });

  it("filters published events with parameters and an allowlisted sort", async () => {
    const query = vi.fn(async (sql: string, _values?: unknown[]) => sql.startsWith("SELECT count")
      ? { rows: [{ total: 0 }] }
      : { rows: [] });
    const categoryId = randomUUID();
    const result = await listEvents({ query } as unknown as Pool, {
      page: 2,
      pageSize: 10,
      search: "x%' OR 1=1 --",
      categoryId,
      language: "English",
      eventType: "CONCERT",
      sort: "title",
    });

    expect(result.pagination).toEqual({ page: 2, pageSize: 10, total: 0, totalPages: 0 });
    expect(query.mock.calls[0]?.[0]).toContain("e.status = 'PUBLISHED'");
    expect(query.mock.calls[0]?.[0]).toContain("e.title ILIKE $4");
    expect(query.mock.calls[0]?.[1]).toEqual([categoryId, "English", "CONCERT", "%x\\%' OR 1=1 --%"]);
    expect(query.mock.calls[1]?.[0]).toContain("ORDER BY e.title ASC");
  });
});

describe("admin category and event APIs", () => {
  function adminToken(userId: string): string {
    return jwt.sign({}, env.jwtAccessSecret, { subject: userId, issuer: "evenza-api", audience: "evenza-client", expiresIn: 60 });
  }

  it("allows an administrator to create categories with a generated slug", async () => {
    const userId = randomUUID();
    const categoryId = randomUUID();
    const query = vi.fn(async (sql: string, _values?: unknown[]) => {
      if (sql.includes("AS \"fullName\"")) return { rows: [{ id: userId, fullName: "Admin", email: "admin@example.com", role: "ADMIN" }] };
      if (sql.includes("INSERT INTO event_categories")) {
        return { rows: [{ id: categoryId, name: "Concerts", slug: "concerts", description: null, created_at: new Date(), updated_at: new Date() }] };
      }
      return { rows: [] };
    });
    const app = createApp(async () => undefined, { query } as unknown as Pool);
    const response = await request(app).post("/api/v1/categories")
      .set("Authorization", `Bearer ${adminToken(userId)}`)
      .send({ name: "Concerts" });

    expect(response.status).toBe(201);
    expect(response.body.data.category.slug).toBe("concerts");
    expect(query.mock.calls[1]?.[1]).toEqual(["Concerts", "concerts", null]);
  });

  it("creates draft events and publishes them through admin-only routes", async () => {
    const userId = randomUUID();
    const categoryId = randomUUID();
    const eventId = randomUUID();
    const eventRow = {
      id: eventId, category_id: categoryId, category_name: "Concerts", title: "Night Show", description: "",
      poster_image_ref: "/media/poster.png", banner_image_ref: null, language: "English", event_type: "CONCERT",
      age_restriction: null, duration_minutes: null, status: "DRAFT", created_at: new Date(), updated_at: new Date(), published_at: null,
    };
    const query = vi.fn(async (sql: string, _values?: unknown[]) => {
      if (sql.includes("AS \"fullName\"")) return { rows: [{ id: userId, fullName: "Admin", email: "admin@example.com", role: "ADMIN" }] };
      if (sql.includes("INSERT INTO events")) return { rows: [eventRow] };
      if (sql.includes("UPDATE events")) return { rows: [{ ...eventRow, status: "PUBLISHED", published_at: new Date() }] };
      return { rows: [] };
    });
    const app = createApp(async () => undefined, { query } as unknown as Pool);
    const token = adminToken(userId);
    const created = await request(app).post("/api/v1/events")
      .set("Authorization", `Bearer ${token}`)
      .send({ categoryId, title: "Night Show", language: "English", eventType: "CONCERT", posterImageRef: "poster.png" });
    expect(created.status).toBe(201);
    expect(created.body.data.event.status).toBe("DRAFT");
    expect(created.body.data.event.posterImageRef).toBe("/media/poster.png");

    const published = await request(app).patch(`/api/v1/events/${eventId}/publish`)
      .set("Authorization", `Bearer ${token}`);
    expect(published.status).toBe(200);
    expect(published.body.data.event.status).toBe("PUBLISHED");
  });
});
