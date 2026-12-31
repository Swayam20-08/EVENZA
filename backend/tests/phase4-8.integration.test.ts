import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import request from "supertest";
import { createApp } from "../src/app";

const enabled = process.env.RUN_DB_INTEGRATION === "1";
const suite = describe.skipIf(!enabled);
const dbUrl = process.env.TEST_DATABASE_URL ?? "postgresql://test:test@localhost/evenza_test";
const dbName = decodeURIComponent(new URL(dbUrl).pathname.slice(1));
const db = new Pool({ connectionString: dbUrl, max: 4 });
const app = createApp(async () => { await db.query("SELECT 1"); }, db);

suite("Phase 4–8 isolated PostgreSQL customer journey", () => {
  let showId = "";
  let categoryId = "";
  let seatIds: string[] = [];
  let customerToken = "";
  let secondCustomerToken = "";
  let adminToken = "";
  let customerId = "";
  let secondCustomerId = "";

  beforeAll(async () => {
    if (!/(?:^|_)test$/.test(dbName)) throw new Error("Integration tests require a database ending in _test");
    await db.query("SELECT 1");
    const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
    const category = await db.query("INSERT INTO event_categories(name,slug) VALUES($1,$2) RETURNING id", [`Journey ${suffix}`, `journey-${suffix}`]);
    const city = await db.query("INSERT INTO cities(name,state,timezone) VALUES($1,$2,$3) RETURNING id", [`Journey ${suffix}`, "Test State", "Asia/Kolkata"]);
    const venue = await db.query("INSERT INTO venues(city_id,name,address_line_1,postal_code) VALUES($1,$2,$3,$4) RETURNING id", [city.rows[0].id, `Venue ${suffix}`, "1 Test Road", "00000"]);
    const hall = await db.query("INSERT INTO halls(venue_id,name) VALUES($1,$2) RETURNING id", [venue.rows[0].id, `Hall ${suffix}`]);
    const seatCategory = await db.query("INSERT INTO seat_categories(code,name) VALUES($1,$2) RETURNING id", [`J${suffix.toUpperCase()}`, `Journey ${suffix}`]);
    categoryId = seatCategory.rows[0].id;
    const row = await db.query("INSERT INTO hall_rows(hall_id,label,display_order) VALUES($1,'A',0) RETURNING id", [hall.rows[0].id]);
    for (let i = 1; i <= 5; i += 1) {
      await db.query("INSERT INTO seats(hall_id,hall_row_id,seat_category_id,seat_number,seat_label,column_order) VALUES($1,$2,$3,$4,$5,$4)", [hall.rows[0].id, row.rows[0].id, categoryId, i, `A${i}`]);
    }
    const seats = await db.query("SELECT id FROM seats WHERE hall_id=$1 ORDER BY seat_number", [hall.rows[0].id]);
    seatIds = seats.rows.map((seat) => seat.id);
    const event = await db.query("INSERT INTO events(category_id,title,description,language,event_type,status,published_at) VALUES($1,$2,'Integration journey','English','CONCERT','PUBLISHED',now()) RETURNING id", [category.rows[0].id, `Journey ${suffix}`]);

    const customer = await request(app).post("/api/v1/auth/register").send({ fullName: "Journey Customer", email: `customer-${suffix}@example.test`, password: "Correct-Horse-42!" });
    expect(customer.status).toBe(201);
    customerId = customer.body.data.user.id;
    customerToken = customer.body.data.accessToken;
    const second = await request(app).post("/api/v1/auth/register").send({ fullName: "Second Customer", email: `second-${suffix}@example.test`, password: "Correct-Horse-42!" });
    expect(second.status).toBe(201);
    secondCustomerId = second.body.data.user.id;
    secondCustomerToken = second.body.data.accessToken;
    const admin = await request(app).post("/api/v1/auth/register").send({ fullName: "Journey Admin", email: `admin-${suffix}@example.test`, password: "Correct-Horse-42!" });
    expect(admin.status).toBe(201);
    await db.query("UPDATE users SET role='ADMIN' WHERE id=$1", [admin.body.data.user.id]);
    const loggedIn = await request(app).post("/api/v1/auth/login").send({ email: `admin-${suffix}@example.test`, password: "Correct-Horse-42!" });
    expect(loggedIn.status).toBe(200);
    adminToken = loggedIn.body.data.accessToken;

    const startsAt = new Date(Date.now() + 60 * 60_000);
    const show = await request(app).post("/api/v1/shows").set("Authorization", `Bearer ${adminToken}`).send({
      eventId: event.rows[0].id,
      hallId: hall.rows[0].id,
      startsAt: startsAt.toISOString(),
      endsAt: new Date(startsAt.getTime() + 2 * 60 * 60_000).toISOString(),
      prices: [{ seatCategoryId: categoryId, price: "25.00" }],
    });
    expect(show.status).toBe(201);
    showId = show.body.data.show.id;
  }, 30_000);

  afterAll(async () => { await db.end(); });

  it("covers auth/RBAC, holds, booking, payment idempotency, ticket verification, expiry, cancellation, and concurrent seat claims", async () => {
    expect((await request(app).get("/health")).body).toEqual({ status: "ok", database: "connected" });
    expect((await request(app).get("/api/v1/admin/dashboard").set("Authorization", `Bearer ${customerToken}`)).status).toBe(403);
    expect((await request(app).get("/api/v1/admin/dashboard").set("Authorization", `Bearer ${adminToken}`)).status).toBe(200);

    const firstSeat = seatIds[0]!;
    const hold = await request(app).post(`/api/v1/shows/${showId}/holds`).set("Authorization", `Bearer ${customerToken}`).set("Idempotency-Key", "journey-hold-001").send({ seatIds: [firstSeat] });
    expect(hold.status).toBe(201);
    const duplicateHold = await request(app).post(`/api/v1/shows/${showId}/holds`).set("Authorization", `Bearer ${customerToken}`).set("Idempotency-Key", "journey-hold-001").send({ seatIds: [firstSeat] });
    expect(duplicateHold.body.data.hold.id).toBe(hold.body.data.hold.id);
    const bookingHeaders = { Authorization: `Bearer ${customerToken}`, "Idempotency-Key": "journey-book-001" };
    const [booking, concurrentBooking] = await Promise.all([
      request(app).post("/api/v1/bookings").set(bookingHeaders).send({ holdId: hold.body.data.hold.id }),
      request(app).post("/api/v1/bookings").set(bookingHeaders).send({ holdId: hold.body.data.hold.id }),
    ]);
    expect(booking.status).toBe(201);
    expect(concurrentBooking.status).toBe(201);
    expect(concurrentBooking.body.data.booking.id).toBe(booking.body.data.booking.id);
    const paid = await request(app).post(`/api/v1/bookings/${booking.body.data.booking.id}/payments`).set("Authorization", `Bearer ${customerToken}`).set("Idempotency-Key", "journey-pay-001").send({ outcome: "SUCCESS" });
    expect(paid.status).toBe(201);
    expect(paid.body.data.tickets).toHaveLength(1);
    const repeatedPayment = await request(app).post(`/api/v1/bookings/${booking.body.data.booking.id}/payments`).set("Authorization", `Bearer ${customerToken}`).set("Idempotency-Key", "journey-pay-001").send({ outcome: "SUCCESS" });
    expect(repeatedPayment.body.data.payment.id).toBe(paid.body.data.payment.id);
    const wrongReplay = await request(app).post(`/api/v1/bookings/${booking.body.data.booking.id}/payments`).set("Authorization", `Bearer ${customerToken}`).set("Idempotency-Key", "journey-pay-001").send({ outcome: "FAILURE" });
    expect(wrongReplay.status).toBe(409);
    const verified = await request(app).post("/api/v1/tickets/verify").set("Authorization", `Bearer ${adminToken}`).send({ qrPayload: paid.body.data.tickets[0].qrPayload });
    expect(verified.status).toBe(200);
    expect(verified.body.data.status).toBe("USED");
    const replayVerify = await request(app).post("/api/v1/tickets/verify").set("Authorization", `Bearer ${adminToken}`).send({ qrPayload: paid.body.data.tickets[0].qrPayload });
    expect(replayVerify.body.data.status).toBe("USED");

    const secondSeat = seatIds[1]!;
    const expiring = await request(app).post(`/api/v1/shows/${showId}/holds`).set("Authorization", `Bearer ${secondCustomerToken}`).set("Idempotency-Key", "journey-hold-exp").send({ seatIds: [secondSeat] });
    expect(expiring.status).toBe(201);
    await db.query("UPDATE seat_holds SET expires_at=now()-interval '1 minute' WHERE id=$1", [expiring.body.data.hold.id]);
    await db.query("UPDATE show_seat_inventory SET hold_expires_at=now()-interval '1 minute' WHERE hold_id=$1", [expiring.body.data.hold.id]);
    const availability = await request(app).get(`/api/v1/shows/${showId}/seats`);
    expect(availability.body.data.seats.find((seat: { seatId: string }) => seat.seatId === secondSeat).status).toBe("AVAILABLE");
    const reclaimed = await request(app).post(`/api/v1/shows/${showId}/holds`).set("Authorization", `Bearer ${secondCustomerToken}`).set("Idempotency-Key", "journey-hold-new").send({ seatIds: [secondSeat] });
    expect(reclaimed.status).toBe(201);

    const thirdSeat = seatIds[2]!;
    const cancellableHold = await request(app).post(`/api/v1/shows/${showId}/holds`).set("Authorization", `Bearer ${customerToken}`).set("Idempotency-Key", "journey-hold-can").send({ seatIds: [thirdSeat] });
    expect(cancellableHold.status).toBe(201);
    const cancellableBooking = await request(app).post("/api/v1/bookings").set("Authorization", `Bearer ${customerToken}`).set("Idempotency-Key", "journey-book-can").send({ holdId: cancellableHold.body.data.hold.id });
    expect(cancellableBooking.status).toBe(201);
    expect((await request(app).post(`/api/v1/bookings/${cancellableBooking.body.data.booking.id}/cancel`).set("Authorization", `Bearer ${customerToken}`)).status).toBe(200);
    const cancellationAvailability = await request(app).get(`/api/v1/shows/${showId}/seats`);
    expect(cancellationAvailability.body.data.seats.find((seat: { seatId: string }) => seat.seatId === thirdSeat).status).toBe("AVAILABLE");

    const failedSeat = seatIds[3]!;
    const failedHold = await request(app).post(`/api/v1/shows/${showId}/holds`).set("Authorization", `Bearer ${customerToken}`).set("Idempotency-Key", "journey-hold-fail").send({ seatIds: [failedSeat] });
    const failedBooking = await request(app).post("/api/v1/bookings").set("Authorization", `Bearer ${customerToken}`).set("Idempotency-Key", "journey-book-fail").send({ holdId: failedHold.body.data.hold.id });
    const failedPayment = await request(app).post(`/api/v1/bookings/${failedBooking.body.data.booking.id}/payments`).set("Authorization", `Bearer ${customerToken}`).set("Idempotency-Key", "journey-pay-fail").send({ outcome: "FAILURE" });
    expect(failedPayment.body.data.payment.status).toBe("FAILED");
    const repeatedFailure = await request(app).post(`/api/v1/bookings/${failedBooking.body.data.booking.id}/payments`).set("Authorization", `Bearer ${customerToken}`).set("Idempotency-Key", "journey-pay-fail").send({ outcome: "FAILURE" });
    expect(repeatedFailure.body.data.payment.id).toBe(failedPayment.body.data.payment.id);

    const [claimA, claimB] = await Promise.all([
      request(app).post(`/api/v1/shows/${showId}/holds`).set("Authorization", `Bearer ${customerToken}`).set("Idempotency-Key", "journey-race-a").send({ seatIds: [seatIds[4]] }),
      request(app).post(`/api/v1/shows/${showId}/holds`).set("Authorization", `Bearer ${secondCustomerToken}`).set("Idempotency-Key", "journey-race-b").send({ seatIds: [seatIds[4]] }),
    ]);
    expect([claimA.status, claimB.status].sort()).toEqual([201, 409]);
    expect(customerId).not.toBe(secondCustomerId);
  }, 30_000);
});
