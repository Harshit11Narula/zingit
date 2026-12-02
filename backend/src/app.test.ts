import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "./app.js";

describe("API (no database required)", () => {
  const app = createApp();

  it("GET /health returns ok", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.segment).toBe("b2b");
  });

  it("GET /api/brands without token returns 401", async () => {
    const res = await request(app).get("/api/brands");
    expect(res.status).toBe(401);
  });

  it("GET /api/admin/reports without token returns 401", async () => {
    const res = await request(app).get("/api/admin/reports");
    expect(res.status).toBe(401);
  });
});
