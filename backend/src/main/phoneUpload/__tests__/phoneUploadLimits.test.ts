import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";

/**
 * A whole school is often one internet address. An open "Scan from phone" window asks every few seconds, and many phones send from the same
 * WiFi: neither may use up the allowance the rest of the school's work shares.
 */

const api = "/api/v1/phone-uploads";
const left = (res: request.Response) => Number(res.headers["ratelimit-remaining"]);
const start = async (token: string) => (await request(app).post(api).set(auth(token))).body.data as { id: string; link: string };
const ask = (token: string, id: string) => request(app).get(`${api}/${id}`).set(auth(token));
const look = (link: string) => request(app).get(`${api}/phone`).set("X-Upload-Link", link);
const general = (token: string) => request(app).get("/api/v1/classroom/my-classes").set(auth(token));

beforeEach(async () => {
  await seedSuperAdmin();
});
afterEach(() => {
  process.env.DISABLE_RATE_LIMIT = "1";
});

describe("the limits of Scan from phone", () => {
  it("the computer's asking is counted for each teacher, not against the school's shared allowance", async () => {
    const s = await classroomSchool();
    const meena = await start(s.tokens.meena);
    const dev = await start(s.tokens.dev);
    process.env.DISABLE_RATE_LIMIT = "0";

    const before = left(await general(s.tokens.meena));
    let last = await ask(s.tokens.meena, meena.id);
    for (let i = 1; i < 20; i += 1) last = await ask(s.tokens.meena, meena.id);
    expect(last.status).toBe(200);
    // Her own count: 20 of it used.
    expect(left(last)).toBe(580);
    // Another teacher at the same address has all of theirs.
    expect(left(await ask(s.tokens.dev, dev.id))).toBe(599);
    // And the general allowance lost only the one general request made now.
    expect(left(await general(s.tokens.meena))).toBe(before - 1);
  });

  it("each code has its own allowance on the phone, so one school's phones do not use up each other's", async () => {
    const s = await classroomSchool();
    const one = await start(s.tokens.meena);
    const two = await start(s.tokens.dev);
    process.env.DISABLE_RATE_LIMIT = "0";

    await look(one.link);
    expect(left(await look(one.link))).toBe(28);
    expect(left(await look(two.link))).toBe(29);
  });
});
