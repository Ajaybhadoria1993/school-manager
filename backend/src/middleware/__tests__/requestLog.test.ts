import { readFileSync } from "fs";
import path from "path";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { hideLinkToken, requestLog } from "../requestLog";

// A link to a paper (`/api/v1/shared/<token>`) opens with no sign-in: the token in it is the key. The access log must never hold it.
const TOKEN = "eyJhbGciOiJIUzI1NiJ9.eyJ0eXAiOiJwYXBlciJ9.c2lnbmF0dXJl";

describe("hideLinkToken", () => {
  it("replaces the token of a shared link and keeps the rest of the address", () => {
    expect(hideLinkToken(`/api/v1/shared/${TOKEN}`)).toBe("/api/v1/shared/:token");
    expect(hideLinkToken(`/api/v1/shared/${TOKEN}?download=1`)).toBe("/api/v1/shared/:token?download=1");
  });

  it("works for a full address too (a referrer)", () => {
    expect(hideLinkToken(`https://school.example/api/v1/shared/${TOKEN}`)).toBe("https://school.example/api/v1/shared/:token");
  });

  it("leaves every other address as it is", () => {
    for (const url of ["/api/v1/students?page=2", "/api/v1/fees/receipts/abc123", "/api/v1/shared", "/health", "-", ""]) {
      expect(hideLinkToken(url)).toBe(url);
    }
  });

  it("hides every token when an address holds more than one", () => {
    expect(hideLinkToken(`/api/v1/shared/${TOKEN}/shared/${TOKEN}`)).toBe("/api/v1/shared/:token/shared/:token");
  });
});

describe("requestLog", () => {
  function logged() {
    const lines: string[] = [];
    const app = express();
    app.use(requestLog("combined", { write: (line: string) => void lines.push(line) }));
    app.get("/api/v1/shared/:token", (_req, res) => void res.json({ ok: true }));
    app.get("/api/v1/students", (_req, res) => void res.json({ ok: true }));
    return { app, lines };
  }

  it("writes a line for a shared link without its token", async () => {
    const { app, lines } = logged();
    const res = await request(app).get(`/api/v1/shared/${TOKEN}?download=1`).set("Referer", `https://x.example/api/v1/shared/${TOKEN}`);
    expect(res.status).toBe(200);
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain(TOKEN);
    expect(lines[0]).not.toContain("eyJ");
    expect(lines[0]).toContain("/api/v1/shared/:token?download=1");
  });

  it("still writes the usual line for every other request", async () => {
    const { app, lines } = logged();
    await request(app).get("/api/v1/students?page=2");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('"GET /api/v1/students?page=2 HTTP/1.1" 200');
  });

  it("the dev format hides it as well", async () => {
    const lines: string[] = [];
    const app = express();
    app.use(requestLog("dev", { write: (line: string) => void lines.push(line) }));
    app.get("/api/v1/shared/:token", (_req, res) => void res.json({ ok: true }));
    await request(app).get(`/api/v1/shared/${TOKEN}`);
    expect(lines[0]).not.toContain(TOKEN);
    expect(lines[0]).toContain("/api/v1/shared/:token");
  });
});

describe("the server's own log", () => {
  it("uses requestLog, never morgan directly (a direct call would write the token again)", () => {
    const source = readFileSync(path.join(__dirname, "..", "..", "app.ts"), "utf8");
    expect(source).toContain("requestLog(");
    expect(source).not.toMatch(/morgan\(/);
  });
});
