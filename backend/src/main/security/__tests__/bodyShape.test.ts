import { describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { createSchool } from "../../../test/schools";
import { auth } from "../../../test/timetable";

/**
 * A hostile caller sends a body that is small in bytes (under the 1 MB limit) but holds hundreds of thousands of wrong items: validating each
 * one costs memory and time of the one process every school shares (zod, GHSA-mrhx-c7xc-m3w5; .max() on a list does not stop it).
 * The answer must be a quick 400 for every route, signed in or not.
 */

const api = "/api/v1";
const ids = (n: number) => Array.from({ length: n }, () => 1);

describe("a body with too many things in it", () => {
  it("is a clean 400 BODY_TOO_COMPLEX on a public route, with nobody signed in", async () => {
    const started = Date.now();
    const res = await request(app).post(`${api}/auth/login`).send({ identifier: "a@b.co", password: "x", junk: ids(450_000) });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("BODY_TOO_COMPLEX");
    expect(res.body.success).toBe(false);
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it("is the same on a route that checks a list (signed in)", async () => {
    const school = await createSchool("Shape School");
    const res = await request(app).post(`${api}/fees/collection/import`).set(auth(school.token)).send({ rows: ids(450_000) });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("BODY_TOO_COMPLEX");
  });

  it("is stopped when it is spread over many small lists, which a limit on each list would let through", async () => {
    const school = await createSchool("Shape School");
    const spread = Object.fromEntries(Array.from({ length: 45 }, (_, i) => [`l${i}`, ids(10_000)]));
    const res = await request(app).post(`${api}/fees/collection/import`).set(auth(school.token)).send({ rows: [{ row: 1 }], ...spread });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("BODY_TOO_COMPLEX");
  });

  it("is stopped when it is nested very deep", async () => {
    const deep = "[".repeat(100_000) + "]".repeat(100_000);
    const res = await request(app).post(`${api}/auth/login`).set("Content-Type", "application/json").send(`{"identifier":"a@b.co","password":"x","junk":${deep}}`);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("BODY_TOO_COMPLEX");
  });

  it("does not give the stranger anything to read: no stack, no internals", async () => {
    const res = await request(app).post(`${api}/auth/login`).send({ junk: ids(450_000) });
    expect(Object.keys(res.body).sort()).toEqual(["code", "message", "success"]);
    expect(JSON.stringify(res.body)).not.toMatch(/\bat [^\s]+ \(|\.[jt]s\b|node_modules|stack/i);
  });
});

describe("a big body the app really sends is not touched", () => {
  it("a fee upload of 2000 rows reaches its own checks (it is not BODY_TOO_COMPLEX, and it is not a 413)", async () => {
    const school = await createSchool("Shape School");
    const row = { row: 1, admissionNumber: "A1", amount: "100", paidOn: "2026-04-01", mode: "cash", reference: "", note: "" };
    const rows = Array.from({ length: 2000 }, (_, i) => ({ ...row, row: i + 1 }));
    const res = await request(app).post(`${api}/fees/collection/import`).set(auth(school.token)).send({ rows });
    expect(res.body.code).not.toBe("BODY_TOO_COMPLEX");
    expect(res.status).not.toBe(413);
  });

  it("an ordinary sign-in still gets its own answer", async () => {
    const res = await request(app).post(`${api}/auth/login`).send({ identifier: "nobody@example.com", password: "Wrong@123" });
    expect(res.body.code).not.toBe("BODY_TOO_COMPLEX");
    expect([400, 401]).toContain(res.status);
  });
});
