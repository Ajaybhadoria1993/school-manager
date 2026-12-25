import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { addTiming, auth } from "../../../test/timetable";
import { clock, instantAt } from "../../../utils/clock";

/**
 * Which weeks say "own" (2026-12-25, the owner: "khali rkha h fir bhi aa rah confusion h"): Weeks 2 to 4 follow Week 1 until they are changed.
 * A week that has its own record but holds exactly what Week 1 holds (both empty, say) is not shown as its own: no dot, no "Same as Week 1".
 * 5 - A: Maths on Tuesday period 1. Week 1 always has its record, so it is always in the list.
 */
const API = "/api/v1";
type School = Awaited<ReturnType<typeof classroomSchool>>;

beforeEach(async () => {
  await seedSuperAdmin();
  vi.spyOn(clock, "now").mockReturnValue(instantAt("2026-11-10", 9 * 60));
});
afterEach(() => vi.restoreAllMocks());

const grid = (s: School, body: object) => request(app).put(`${API}/timetable/grid`).set(auth(s.token)).send({ ...s.a, ...body });
const own = async (s: School, week = 1) =>
  ((await request(app).get(`${API}/timetable/grid`).query({ ...s.a, week }).set(auth(s.token))).body.data.weeks as { week: number; own: boolean }[]).filter((w) => w.own).map((w) => w.week);

async function ready() {
  const s = await classroomSchool();
  await addTiming(s.token);
  return { s, maths: [{ day: 2, period: 1, lessons: [{ subjectId: s.maths }] }] };
}

describe("a week that holds what Week 1 holds is not its own", () => {
  it("a week saved empty while Week 1 is empty", async () => {
    const { s } = await ready();
    expect((await grid(s, { week: 2, cells: [] })).status).toBe(200);
    expect(await own(s, 2)).toEqual([1]);
  });

  it("a week saved with the same lessons as Week 1", async () => {
    const { s, maths } = await ready();
    expect((await grid(s, { cells: maths })).status).toBe(200);
    expect((await grid(s, { week: 2, cells: maths })).status).toBe(200);
    expect(await own(s, 2)).toEqual([1]);
  });

  it("a week that differs from Week 1 is its own, and so is an empty week while Week 1 has lessons", async () => {
    const { s, maths } = await ready();
    expect((await grid(s, { cells: maths })).status).toBe(200);
    expect((await grid(s, { week: 2, cells: [{ day: 3, period: 1, lessons: [{ subjectId: s.maths }] }] })).status).toBe(200);
    expect((await grid(s, { week: 3, cells: [] })).status).toBe(200);
    expect(await own(s, 2)).toEqual([1, 2, 3]);
  });
});
