import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { addTiming, auth } from "../../../test/timetable";
import { clock, instantAt } from "../../../utils/clock";

/**
 * Clear > Only the teachers (2026-12-25, the owner: "teacher s remove krne h sirf agr tick kro"): the week keeps its subjects and loses its
 * teachers, the subject list's main teachers too (else the lessons would still follow them). A week with its own timetable keeps the teachers it
 * had. Meena teaches 5 - A's Mathematics, Dev its English.
 */
const API = "/api/v1";
type School = Awaited<ReturnType<typeof classroomSchool>>;

beforeEach(async () => {
  await seedSuperAdmin();
  vi.spyOn(clock, "now").mockReturnValue(instantAt("2026-11-10", 9 * 60));
});
afterEach(() => vi.restoreAllMocks());

const grid = (s: School, body: object) => request(app).put(`${API}/timetable/grid`).set(auth(s.token)).send({ ...s.a, ...body });
const readGrid = async (s: School, week = 1) =>
  (await request(app).get(`${API}/timetable/grid`).query({ ...s.a, week }).set(auth(s.token))).body.data as {
    cells: { day: number; period: number; lessons: { subjectId: string; teacherId: string | null }[] }[];
    allotments: { subjectId: string; teacherId: string | null }[];
  };
const lessons = (view: Awaited<ReturnType<typeof readGrid>>) => view.cells.map((c) => `${c.day}.${c.period} ${c.lessons[0].teacherId ?? "main"}`);

async function ready() {
  const s = await classroomSchool();
  await addTiming(s.token);
  const cells = [
    { day: 2, period: 1, lessons: [{ subjectId: s.maths }] },
    { day: 2, period: 2, lessons: [{ subjectId: s.english }] },
  ];
  expect((await grid(s, { cells })).status).toBe(200);
  return { s, cells };
}

describe("clear only the teachers", () => {
  it("keeps the subjects and takes the main teachers away", async () => {
    const { s, cells } = await ready();
    const res = await grid(s, { cells, clearTeachers: true });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const view = await readGrid(s);
    expect(lessons(view)).toEqual(["2.1 main", "2.2 main"]);
    expect(view.allotments.filter((a) => a.subjectId === s.maths || a.subjectId === s.english).map((a) => a.teacherId)).toEqual([null, null]);
  });

  it("keeps a teacher a lesson names (a day that is over)", async () => {
    const { s } = await ready();
    const res = await grid(s, { cells: [{ day: 2, period: 1, lessons: [{ subjectId: s.maths, teacherId: s.meena }] }, { day: 2, period: 2, lessons: [{ subjectId: s.english }] }], clearTeachers: true });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(lessons(await readGrid(s))).toEqual([`2.1 ${s.meena}`, "2.2 main"]);
  });

  it("leaves a week with its own timetable with the teachers it had", async () => {
    const { s, cells } = await ready();
    expect((await grid(s, { week: 2, cells })).status).toBe(200);
    expect((await grid(s, { cells, clearTeachers: true })).status).toBe(200);
    expect(lessons(await readGrid(s, 2))).toEqual([`2.1 ${s.meena}`, `2.2 ${s.dev}`]);
  });

  it("without it the main teachers stay", async () => {
    const { s, cells } = await ready();
    expect((await grid(s, { cells })).status).toBe(200);
    const view = await readGrid(s);
    expect(view.allotments.find((a) => a.subjectId === s.maths)?.teacherId).toBe(s.meena);
  });
});
