import { describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { createSchool } from "../../../test/schools";
import { callablePath, listRoutes } from "../../../test/routeList";
import { auth } from "../../../test/timetable";

/**
 * Every route the app has, found by walking Express's own router (src/test/routeList.ts), not a list somebody keeps by hand: a route added
 * tomorrow without a sign-in guard fails here the same day. The only routes an anonymous caller may reach are named below, each with why.
 */
const PUBLIC: Record<string, string> = {
  "GET /health": "the load balancer's check",
  "POST /api/v1/auth/login": "sign in",
  "POST /api/v1/auth/refresh": "its refresh token is the proof",
  "POST /api/v1/auth/logout": "its refresh token is the proof",
  "POST /api/v1/auth/signup": "a school registers",
  "POST /api/v1/auth/google": "sign in with Google: the token Google signed is the proof",
  "POST /api/v1/auth/google/signup": "a school registers with Google: the same signed token",
  "POST /api/v1/auth/invite/check": "a one-time link",
  "POST /api/v1/auth/accept-invite": "a one-time link",
  "POST /api/v1/auth/login-invite/check": "a one-time link",
  "POST /api/v1/auth/login-invite/accept": "a one-time link",
  "POST /api/v1/auth/forgot-password": "the reset form",
  "POST /api/v1/auth/reset-password": "a one-time link",
  "POST /api/v1/parent-auth/send-otp": "the parent app's sign-in",
  "POST /api/v1/parent-auth/resend-otp": "the parent app's sign-in",
  "POST /api/v1/parent-auth/verify-otp": "the parent app's sign-in",
  "POST /api/v1/parent-auth/select-school": "the parent app's sign-in (a one-time selection token)",
  "POST /api/v1/transport/tracking/session": "the driver's phone: its private link is the proof",
  "POST /api/v1/transport/tracking/ping": "the driver's phone: its private link is the proof",
  "POST /api/v1/transport/tracking/stop": "the driver's phone: its private link is the proof",
  "GET /api/v1/shared/:token": "a fee receipt or bill sent to a parent: its signed link is the proof",
  "POST /api/v1/subscription/webhook/razorpay": "Razorpay reports a payment: its signature over the body is the proof",
  "GET /api/v1/public/schools/:id/logo": "an image tag cannot send a sign-in",
  "GET /api/v1/phone-uploads/phone": "the phone that scanned the QR code: its one-time link is the proof",
  "POST /api/v1/phone-uploads/phone": "the phone that scanned the QR code: its one-time link is the proof",
};

const routes = listRoutes(app);

describe("every route is behind a sign-in, except the named public ones", () => {
  it("finds the routes (a broken lister must not make this test pass by testing nothing)", () => {
    expect(routes.length).toBeGreaterThan(300);
    expect(routes.some((r) => r.path.startsWith("/api/v1/students") && r.method === "post")).toBe(true);
  });

  it("an anonymous caller is refused on every other route", async () => {
    const open: string[] = [];
    for (const r of routes) {
      if (PUBLIC[`${r.method.toUpperCase()} ${r.path}`]) continue;
      const res = await request(app)[r.method](callablePath(r.path)).send({});
      if (res.status !== 401) open.push(`${r.method.toUpperCase()} ${r.path} -> ${res.status}`);
    }
    expect(open).toEqual([]);
  }, 120000);

  it("the public list has no stale entry (a route removed or renamed must leave it)", () => {
    const real = new Set(routes.map((r) => `${r.method.toUpperCase()} ${r.path}`));
    expect(Object.keys(PUBLIC).filter((k) => !real.has(k))).toEqual([]);
  });

  it("a school admin's token is no key to the platform's routes (/tenants is the super admin's)", async () => {
    const school = await createSchool("Guard School");
    for (const r of routes.filter((x) => x.path.startsWith("/api/v1/tenants"))) {
      const res = await request(app)[r.method](callablePath(r.path)).set(auth(school.token)).send({});
      expect([401, 403], `${r.method.toUpperCase()} ${r.path} -> ${res.status}`).toContain(res.status);
    }
  }, 60000);
});
