import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";

describe("GET /health", () => {
  it("reports a healthy database", async () => {
    const checkDatabase = vi.fn().mockResolvedValue(undefined);
    const response = await request(createApp(checkDatabase)).get("/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok", database: "connected" });
    expect(checkDatabase).toHaveBeenCalledOnce();
  });

  it("returns a service error when the database check fails", async () => {
    const checkDatabase = vi.fn().mockRejectedValue(new Error("database offline"));
    const response = await request(createApp(checkDatabase)).get("/health");

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe("INTERNAL_ERROR");
    expect(response.body.error).not.toHaveProperty("detail");
  });
});
