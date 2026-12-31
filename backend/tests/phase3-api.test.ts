import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import request from "supertest";
import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { env } from "../src/config/env";
import { createApp } from "../src/app";
import { createShow } from "../src/modules/shows/show.service";

const now = new Date("2026-01-01T12:00:00.000Z");
const cityId = randomUUID();
const venueId = randomUUID();
const hallId = randomUUID();
const rowId = randomUUID();
const categoryId = randomUUID();
const showId = randomUUID();
const userId = randomUUID();
const showTimes = { startsAt: "2027-02-01T10:00:00Z", endsAt: "2027-02-01T12:00:00Z" };

function token(role: "ADMIN" | "CUSTOMER" = "ADMIN") {
  return jwt.sign({ role }, env.jwtAccessSecret, { subject: userId, issuer: "evenza-api", audience: "evenza-client", expiresIn: 60 });
}
function auth(role: "ADMIN" | "CUSTOMER" = "ADMIN") { return { Authorization: `Bearer ${token(role)}` }; }
function makePool(implementation: (sql: string, values?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>>; rowCount?: number | null }>) {
  const query = vi.fn(implementation);
  const pool = { query, connect: vi.fn(async () => ({ query, release: vi.fn() })) } as unknown as Pool;
  return { pool, query, app: createApp(async () => undefined, pool) };
}
const dbUser = { id: userId, fullName: "Admin", email: "admin@example.com", role: "ADMIN" };
function genericPool(authenticatedRole: "ADMIN" | "CUSTOMER" = "ADMIN") {
  return makePool(async (sql) => {
    if (sql.includes("FROM users WHERE id")) return { rows: [{ ...dbUser, role: authenticatedRole }] };
    if (sql.includes("INSERT INTO cities")) return { rows: [{ id: cityId, name: "Pune", state: "MH", country_code: "IN", timezone: "Asia/Kolkata", is_active: true, created_at: now, updated_at: now }] };
    if (sql.includes("UPDATE cities SET")) return { rows: [{ id: cityId, name: "Pune", state: "MH", country_code: "IN", timezone: "Asia/Kolkata", is_active: true, created_at: now, updated_at: now }] };
    if (sql.includes("FROM cities WHERE id = $1")) return { rows: [{ id: cityId, name: "Pune", state: "MH", country_code: "IN", timezone: "Asia/Kolkata", is_active: true, created_at: now, updated_at: now }] };
    if (sql.includes("FROM cities") && sql.includes("ORDER BY name")) return { rows: [{ id: cityId, name: "Pune", state: "MH", country_code: "IN", timezone: "Asia/Kolkata", is_active: true, created_at: now, updated_at: now }] };
    if (sql.includes("INSERT INTO venues")) return { rows: [{ id: venueId, city_id: cityId, city_name: "Pune", state: "MH", name: "Arena", address_line_1: "Main Road", address_line_2: null, locality: null, postal_code: "411001", description: "", image_ref: null, status: "ACTIVE", created_at: now, updated_at: now }] };
    if (sql.includes("UPDATE venues v SET")) return { rows: [{ id: venueId, city_id: cityId, city_name: "Pune", state: "MH", name: "Arena", address_line_1: "Main Road", address_line_2: null, locality: null, postal_code: "411001", description: "", image_ref: null, status: "ACTIVE", created_at: now, updated_at: now }] };
    if (sql.includes("count(*)::int AS total FROM venues")) return { rows: [{ total: 1 }] };
    if (sql.includes("FROM venues v JOIN cities c")) return { rows: [{ id: venueId, city_id: cityId, city_name: "Pune", state: "MH", name: "Arena", address_line_1: "Main Road", address_line_2: null, locality: null, postal_code: "411001", description: "", image_ref: null, status: "ACTIVE", created_at: now, updated_at: now }] };
    if (sql.includes("INSERT INTO seat_categories")) return { rows: [{ id: categoryId, code: "GOLD", name: "Gold", description: "", display_order: 0, is_active: true, created_at: now, updated_at: now }] };
    if (sql.includes("UPDATE seat_categories SET")) return { rows: [{ id: categoryId, code: "GOLD", name: "Gold", description: "", display_order: 0, is_active: true, created_at: now, updated_at: now }] };
    if (sql.includes("FROM seat_categories")) return { rows: [{ id: categoryId, code: "GOLD", name: "Gold", description: "", display_order: 0, is_active: true, created_at: now, updated_at: now }] };
    if (sql.includes("INSERT INTO halls")) return { rows: [{ id: hallId, venue_id: venueId, name: "Hall A", hall_type: "AUDITORIUM", description: "", status: "ACTIVE", created_at: now, updated_at: now }] };
    if (sql.includes("UPDATE halls SET")) return { rows: [{ id: hallId, venue_id: venueId, name: "Hall A", hall_type: "AUDITORIUM", description: "", status: "ACTIVE", created_at: now, updated_at: now }] };
    if (sql.includes("FROM halls") && sql.includes("JOIN venues")) return { rows: [{ id: hallId, venue_id: venueId, name: "Hall A", hall_type: "AUDITORIUM", description: "", status: "ACTIVE", created_at: now, updated_at: now }] };
    if (sql.includes("INSERT INTO hall_rows")) return { rows: [{ id: rowId, hall_id: hallId, label: "A", display_order: 1, is_active: true, created_at: now, updated_at: now }] };
    if (sql.includes("UPDATE hall_rows SET")) return { rows: [{ id: rowId, hall_id: hallId, label: "A", display_order: 1, is_active: true, created_at: now, updated_at: now }] };
    if (sql.includes("INSERT INTO seats")) return { rows: [{ id: randomUUID(), hall_id: hallId, hall_row_id: rowId, seat_category_id: categoryId, seat_number: 1, seat_label: "A1", column_order: 1, is_active: true, created_at: now, updated_at: now }] };
    if (sql.includes("UPDATE seats s SET")) return { rows: [{ id: randomUUID(), hall_id: hallId, hall_row_id: rowId, seat_category_id: categoryId, seat_number: 1, seat_label: "A1", column_order: 1, is_active: true, created_at: now, updated_at: now }] };
    if (sql.includes("SELECT h.id, h.venue_id, h.name, h.hall_type")) return { rows: [{ id: hallId, venue_id: venueId, name: "Hall A", hall_type: "AUDITORIUM" }] };
    if (sql.includes("SELECT r.id AS row_id")) return { rows: [{ row_id: rowId, row_label: "A", row_order: 1, seat_id: randomUUID(), seat_number: 1, seat_label: "A1", column_order: 1, category_id: categoryId, category_code: "GOLD", category_name: "Gold" }] };
    if (sql.includes("SELECT id FROM halls") || sql.includes("SELECT id FROM events")) return { rows: [{ id: sql.includes("FROM events") ? randomUUID() : hallId }] };
    if (sql.includes("SELECT DISTINCT s.seat_category_id")) return { rows: [{ id: categoryId }] };
    if (sql.includes("INSERT INTO shows")) return { rows: [{ id: showId, event_id: randomUUID(), hall_id: hallId, starts_at: now, ends_at: new Date(now.getTime() + 7_200_000), status: "SCHEDULED", created_at: now, updated_at: now }] };
    if (sql.includes("INSERT INTO show_seat_inventory")) return { rows: [], rowCount: 1 };
    if (sql.includes("count(*)::text AS count FROM seats")) return { rows: [{ count: "1" }] };
    if (sql.includes("SELECT hall_id FROM shows WHERE id=$1")) return { rows: [{ hall_id: hallId }] };
    if (sql.includes("SELECT hall_id FROM seats WHERE id = $1")) return { rows: [{ hall_id: hallId }] };
    if (sql.includes("SELECT hall_id,starts_at,ends_at,status FROM shows")) return { rows: [{ hall_id: hallId, starts_at: now, ends_at: new Date(now.getTime() + 7_200_000), status: "SCHEDULED" }] };
    if (sql.includes("UPDATE shows SET starts_at")) return { rows: [{ id: showId, event_id: randomUUID(), hall_id: hallId, starts_at: now, ends_at: new Date(now.getTime() + 7_200_000), status: "SCHEDULED", created_at: now, updated_at: now }] };
    if (sql.includes("UPDATE shows SET status='CANCELLED'")) return { rows: [{ id: showId }] };
    if (sql.includes("UPDATE show_seat_inventory")) return { rows: [], rowCount: 1 };
    if (sql.includes("SELECT i.id,i.seat_id")) return { rows: [{ id: randomUUID(), seat_id: randomUUID(), row_label_snapshot: "A", seat_label_snapshot: "A1", seat_category_code_snapshot: "GOLD", seat_category_name_snapshot: "Gold", price_amount: "25.00", status: "AVAILABLE" }] };
    if (sql.includes("SELECT 1 FROM shows")) return { rows: [{ "?column?": 1 }] };
    if (sql.includes("SELECT sh.id")) return { rows: [{ id: showId, event_id: randomUUID(), hall_id: hallId, starts_at: now, ends_at: new Date(now.getTime() + 7_200_000), status: "SCHEDULED", created_at: now, updated_at: now, event_title: "Concert", hall_name: "Hall A", venue_name: "Arena", city_name: "Pune" }] };
    return { rows: [], rowCount: 1 };
  });
}

describe("Phase 3 city, venue, hall, seat and show APIs", () => {
  it("lists and creates cities; validates timezone and duplicate errors", async () => {
    const { app, query } = genericPool();
    expect((await request(app).get("/api/v1/cities")).status).toBe(200);
    expect((await request(app).post("/api/v1/cities").set(auth()).send({ name: "Pune", state: "MH", timezone: "Not/AZone" })).status).toBe(400);
    const created = await request(app).post("/api/v1/cities").set(auth()).send({ name: " Pune ", state: "MH", timezone: "Asia/Kolkata" });
    expect(created.status).toBe(201);
    expect(query.mock.calls.some(([, values]) => values?.[0] === "Pune")).toBe(true);
  });

  it("lists and creates venues with paging and rejects malformed input", async () => {
    const { app } = genericPool();
    const list = await request(app).get(`/api/v1/venues?cityId=${cityId}`);
    expect(list.status).toBe(200);
    expect(list.body.data.pagination.total).toBe(1);
    expect((await request(app).post("/api/v1/venues").set(auth()).send({ cityId, name: "Arena" })).status).toBe(400);
    expect((await request(app).post("/api/v1/venues").set(auth()).send({ cityId, name: "Arena", addressLine1: "Main Road", postalCode: "411001" })).status).toBe(201);
  });

  it("creates categories, halls, rows and seats, and returns a nested public layout", async () => {
    const { app } = genericPool();
    expect((await request(app).post("/api/v1/seat-categories").set(auth()).send({ code: "gold", name: "Gold" })).status).toBe(201);
    expect((await request(app).post(`/api/v1/halls/venues/${venueId}/halls`).set(auth()).send({ name: "Hall A", hallType: "AUDITORIUM" })).status).toBe(201);
    expect((await request(app).post(`/api/v1/halls/${hallId}/rows`).set(auth()).send({ label: "A", displayOrder: 1 })).status).toBe(201);
    const seats = await request(app).post(`/api/v1/halls/${hallId}/seats`).set(auth()).send({ seats: [{ hallRowId: rowId, seatCategoryId: categoryId, seatNumber: 1, seatLabel: "A1", columnOrder: 1 }] });
    expect(seats.status).toBe(201);
    expect((await request(app).get(`/api/v1/halls/${hallId}/layout`)).body.data.rows[0].seats[0].seatLabel).toBe("A1");
  });

  it("updates city, venue, category, hall, row and seat records", async () => {
    const { app } = genericPool();
    expect((await request(app).patch(`/api/v1/cities/${cityId}`).set(auth()).send({ isActive: true })).status).toBe(200);
    expect((await request(app).patch(`/api/v1/venues/${venueId}`).set(auth()).send({ name: "Arena" })).status).toBe(200);
    expect((await request(app).patch(`/api/v1/seat-categories/${categoryId}`).set(auth()).send({ name: "Premium" })).status).toBe(200);
    expect((await request(app).patch(`/api/v1/halls/${hallId}`).set(auth()).send({ name: "Hall A" })).status).toBe(200);
    expect((await request(app).patch(`/api/v1/halls/${hallId}/rows/${rowId}`).set(auth()).send({ label: "B" })).status).toBe(200);
    expect((await request(app).patch(`/api/v1/halls/seats/${randomUUID()}`).set(auth()).send({ seatLabel: "A1" })).status).toBe(200);
  });

  it("maps duplicate seat constraints to a safe conflict response", async () => {
    const duplicate = genericPool();
    duplicate.query.mockImplementation(async (sql) => {
      if (sql.includes("INSERT INTO seats")) throw Object.assign(new Error("unique violation"), { code: "23505", detail: "private constraint detail" });
      return await genericPool().query(sql);
    });
    const response = await request(duplicate.app).post(`/api/v1/halls/${hallId}/seats`).set(auth()).send({ seats: [{ hallRowId: rowId, seatCategoryId: categoryId, seatNumber: 1, seatLabel: "A1", columnOrder: 1 }] });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("SEAT_EXISTS");
    expect(JSON.stringify(response.body)).not.toContain("private constraint detail");
    expect(duplicate.query.mock.calls.some(([sql]) => sql === "ROLLBACK")).toBe(true);
  });

  it("blocks customers from all Phase 3 administrative write routes", async () => {
    const { app, query } = genericPool("CUSTOMER");
    const attempts = [
      request(app).post("/api/v1/cities").set(auth("CUSTOMER")).send({ name: "Pune", state: "MH", timezone: "Asia/Kolkata" }),
      request(app).post("/api/v1/venues").set(auth("CUSTOMER")).send({}),
      request(app).post("/api/v1/seat-categories").set(auth("CUSTOMER")).send({}),
      request(app).post(`/api/v1/halls/${hallId}/rows`).set(auth("CUSTOMER")).send({}),
      request(app).post("/api/v1/shows").set(auth("CUSTOMER")).send({}),
    ];
    for (const attempt of attempts) expect((await attempt).status).toBe(403);
    expect(query.mock.calls.filter(([sql]) => sql.includes("FROM users WHERE id")).length).toBe(5);
  });

  it("creates a show with inventory, updates its time, returns seats and cancels inventory", async () => {
    const { app, query } = genericPool();
    const created = await request(app).post("/api/v1/shows").set(auth()).send({ eventId: randomUUID(), hallId, ...showTimes, prices: [{ seatCategoryId: categoryId, price: "25.00" }] });
    expect(created.status).toBe(201);
    expect(created.body.data.show.inventoryCount).toBe(1);
    expect(query.mock.calls.some(([sql]) => sql.includes("INSERT INTO show_seat_inventory"))).toBe(true);
    expect((await request(app).patch(`/api/v1/shows/${showId}`).set(auth()).send({ startsAt: "2027-02-01T11:00:00Z" })).status).toBe(200);
    expect((await request(app).get(`/api/v1/shows/${showId}/seats`)).body.data.seats[0].price).toBe("25.00");
    expect((await request(app).post(`/api/v1/shows/${showId}/cancel`).set(auth()).send()).status).toBe(200);
    expect(query.mock.calls.some(([sql]) => sql.includes("UPDATE show_seat_inventory SET status='BLOCKED'"))).toBe(true);
  });

  it("rejects invalid pricing, overlapping scheduling, and rolls back failed inventory generation", async () => {
    const invalid = genericPool();
    expect((await request(invalid.app).post("/api/v1/shows").set(auth()).send({ eventId: randomUUID(), hallId, ...showTimes, prices: [{ seatCategoryId: categoryId, price: "-3" }] })).status).toBe(400);

    const overlap = genericPool();
    overlap.query.mockImplementation(async (sql) => {
      if (sql.includes("INSERT INTO shows")) throw Object.assign(new Error("exclusion violation"), { code: "23P01" });
      return await genericPool().query(sql);
    });
    const response = await request(overlap.app).post("/api/v1/shows").set(auth()).send({ eventId: randomUUID(), hallId, ...showTimes, prices: [{ seatCategoryId: categoryId, price: "20" }] });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("SHOW_TIME_CONFLICT");
    expect(overlap.query.mock.calls.some(([sql]) => sql === "ROLLBACK")).toBe(true);

    const failedInventory = genericPool();
    failedInventory.query.mockImplementation(async (sql) => {
      if (sql.includes("INSERT INTO show_seat_inventory")) return { rows: [], rowCount: 0 };
      if (sql.includes("count(*)::text AS count FROM seats")) return { rows: [{ count: "1" }] };
      return await genericPool().query(sql);
    });
    const failed = await request(failedInventory.app).post("/api/v1/shows").set(auth()).send({ eventId: randomUUID(), hallId, ...showTimes, prices: [{ seatCategoryId: categoryId, price: "20" }] });
    expect(failed.status).toBe(409);
    expect(failedInventory.query.mock.calls.some(([sql]) => sql === "ROLLBACK")).toBe(true);
  });

  it("returns a validation error when a partial time update would invert the show interval", async () => {
    const invalidUpdate = genericPool();
    invalidUpdate.query.mockImplementation(async (sql) => {
      if (sql.includes("UPDATE shows SET starts_at")) throw Object.assign(new Error("check violation"), { code: "23514" });
      return await genericPool().query(sql);
    });
    const response = await request(invalidUpdate.app).patch(`/api/v1/shows/${showId}`).set(auth()).send({ startsAt: "2027-02-01T14:00:00Z" });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("SHOW_TIME_INVALID");
    expect(invalidUpdate.query.mock.calls.some(([sql]) => sql === "ROLLBACK")).toBe(true);
  });
});

describe("Phase 3 scheduling transaction behavior", () => {
  it("serializes competing schedule attempts and leaves only one show committed", async () => {
    let booked = false;
    let pending = Promise.resolve();
    const pool = {
      connect: async () => ({
        query: async (sql: string) => {
          if (sql.includes("INSERT INTO shows")) {
            let release!: () => void;
            const previous = pending;
            pending = new Promise<void>((resolve) => { release = resolve; });
            await previous;
            if (booked) { release(); throw Object.assign(new Error("overlap"), { code: "23P01" }); }
            booked = true;
            release();
            return { rows: [{ id: randomUUID(), event_id: randomUUID(), hall_id: hallId, starts_at: now, ends_at: new Date(now.getTime() + 60_000), status: "SCHEDULED", created_at: now, updated_at: now }] };
          }
          if (sql.includes("SELECT DISTINCT s.seat_category_id")) return { rows: [{ id: categoryId }] };
          if (sql.includes("FROM halls h JOIN venues v")) return { rows: [{ id: hallId }] };
          if (sql.includes("SELECT id FROM events WHERE id=$1 AND status='PUBLISHED'")) return { rows: [{ id: randomUUID() }] };
          if (sql.includes("INSERT INTO show_seat_inventory")) return { rows: [], rowCount: 1 };
          if (sql.includes("count(*)::text AS count")) return { rows: [{ count: "1" }] };
          return { rows: [] };
        }, release: vi.fn(),
      }),
    } as unknown as Pool;
    const input = { eventId: randomUUID(), hallId, ...showTimes, prices: [{ seatCategoryId: categoryId, price: "10" }] };
    const results = await Promise.allSettled([createShow(pool, input), createShow(pool, input)]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
  });
});
