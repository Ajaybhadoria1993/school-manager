import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import { Types } from "mongoose";
import app from "../../../app";
import { env } from "../../../config/env";
import { signAccessToken } from "../../../utils/authUtils";

/**
 * The general limit is counted for each signed-in person, not for each internet address: a whole school is often one address, and one
 * busy morning must not lock everybody out. Without a sign-in (or with a made-up one) it is still counted for the address.
 */

// An address with nothing behind it: the limit is counted before the route is looked for, and no database work is done.
const call = (token?: string) => {
  const req = request(app).get("/api/v1/nothing-here");
  return token ? req.set({ Authorization: `Bearer ${token}` }) : req;
};
const left = (res: request.Response) => Number(res.headers["ratelimit-remaining"]);
const someone = () => ({ userId: new Types.ObjectId().toString(), role: "teacher", tenantId: new Types.ObjectId().toString() }) as Parameters<typeof signAccessToken>[0];

beforeAll(() => {
  process.env.DISABLE_RATE_LIMIT = "0";
});
afterAll(() => {
  process.env.DISABLE_RATE_LIMIT = "1";
});

describe("the general limit", () => {
  it("gives each signed-in person at one address their own 600", async () => {
    const one = signAccessToken(someone());
    const two = signAccessToken(someone());
    expect(left(await call(one))).toBe(599);
    expect(left(await call(one))).toBe(598);
    expect(left(await call(two))).toBe(599);
  });

  it("counts a person's expired sign-in as theirs, so the moment before a refresh does not use up the address", async () => {
    const who = someone();
    const before = left(await call());
    expect(left(await call(signAccessToken(who)))).toBe(599);
    const expired = jwt.sign({ ...who, exp: Math.floor(Date.now() / 1000) - 60 }, env.jwtSecret);
    expect(left(await call(expired))).toBe(598);
    expect(left(await call())).toBe(before - 1);
  });

  it("counts for the address without a sign-in, and with one that is made up", async () => {
    const first = left(await call());
    expect(left(await call("junk"))).toBe(first - 1);
    expect(left(await call(jwt.sign(someone(), "not-our-secret-not-our-secret-not-our-secret")))).toBe(first - 2);
  });

  it("stops the one person who goes over, and nobody else at the address", async () => {
    const busy = signAccessToken(someone());
    for (let i = 0; i < 600; i += 1) await call(busy);
    const blocked = await call(busy);
    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe("RATE_LIMITED");
    expect((await call(signAccessToken(someone()))).status).toBe(404);
  }, 120_000);
});
