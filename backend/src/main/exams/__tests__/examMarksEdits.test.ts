import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";

/**
 * When a marks sheet can be changed (2026-12-06, the owner's rule, kept by the server so the website and the phone agree): a teacher enters a
 * class's marks of a paper once and may change them once; after that the sheet is locked for teachers. The school can still correct it. The
 * sheet says when the marks were entered and last saved, by whom, and what is left.
 */

const api = "/api/v1/exams";
const PAST = "2026-09-15";
const EXAM = { name: "Half-Yearly Exam", type: "half_yearly", startDate: "2026-04-10", endDate: "2027-03-20" };

type Sheet = {
  students: { name: string; marks: number | null; absent: boolean }[];
  entry: { enteredAt: string; editedAt: string; enteredBy: string; editedBy: string } | null;
  limited: boolean;
  editsLeft: number;
  locked: boolean;
};

async function setUp() {
  const s = await classroomSchool();
  const exam = (await request(app).post(api).set(auth(s.token)).send(EXAM)).body.data as { id: string };
  const paper = (
    await request(app)
      .post(`${api}/${exam.id}/papers`)
      .set(auth(s.token))
      .send({ classIds: [s.class5.id], papers: [{ subjectId: s.maths, date: PAST, startTime: "09:00", durationMinutes: 60, maxMarks: 50 }] })
  ).body.data.items[0] as { id: string };
  const sheet = async (token: string) => (await request(app).get(`${api}/papers/${paper.id}/marks?classId=${s.a.classId}&sectionId=${s.a.sectionId ?? "none"}`).set(auth(token))).body.data as Sheet;
  const save = (token: string, asha: number, maxMarks?: number) =>
    request(app)
      .put(`${api}/papers/${paper.id}/marks`)
      .set(auth(token))
      .send({ classId: s.a.classId, sectionId: s.a.sectionId, marks: [{ studentId: s.asha.id, marks: asha, absent: false }], ...(maxMarks ? { maxMarks } : {}) });
  return { s, sheet, save };
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a teacher's marks sheet: entered once, changed once", () => {
  it("is open before anything is entered, with one change left after the first save", async () => {
    const { s, sheet } = await setUp();
    expect(await sheet(s.tokens.meena)).toMatchObject({ entry: null, limited: true, editsLeft: 1, locked: false });
  });

  it("takes the first entry and one change, then is locked: the third save is refused and the marks stay", async () => {
    const { s, sheet, save } = await setUp();
    expect((await save(s.tokens.meena, 40)).status).toBe(200);
    expect(await sheet(s.tokens.meena)).toMatchObject({ limited: true, editsLeft: 1, locked: false });
    expect((await save(s.tokens.meena, 42)).status).toBe(200);
    expect(await sheet(s.tokens.meena)).toMatchObject({ editsLeft: 0, locked: true });
    const third = await save(s.tokens.meena, 45);
    expect(third.status).toBe(409);
    expect(third.body.code).toBe("MARKS_LOCKED");
    expect((await sheet(s.tokens.meena)).students.find((c) => c.name === "Asha Verma")?.marks).toBe(42);
  });

  it("a save that changes nothing is not counted (2026-12-08, owner chose B): the teacher keeps her change for a real mistake", async () => {
    const { s, sheet, save } = await setUp();
    expect((await save(s.tokens.meena, 40)).status).toBe(200);
    const entered = (await sheet(s.token)).entry!;
    // Save pressed again with the same marks: still one change left, and nothing says it was edited.
    expect((await save(s.tokens.meena, 40)).status).toBe(200);
    expect(await sheet(s.tokens.meena)).toMatchObject({ editsLeft: 1, locked: false });
    expect((await sheet(s.token)).entry!.editedAt).toBe(entered.editedAt);
    // The real change is still hers; then the sheet is locked.
    expect((await save(s.tokens.meena, 42)).status).toBe(200);
    expect(await sheet(s.tokens.meena)).toMatchObject({ editsLeft: 0, locked: true });
    // On a locked sheet, the same marks again are not a change either: no error, nothing moves.
    expect((await save(s.tokens.meena, 42)).status).toBe(200);
    expect((await save(s.tokens.meena, 45)).body.code).toBe("MARKS_LOCKED");
    expect((await sheet(s.tokens.meena)).students.find((c) => c.name === "Asha Verma")?.marks).toBe(42);
  });

  it("the same marks out of something else is a change", async () => {
    const { s, sheet, save } = await setUp();
    await save(s.tokens.meena, 40);
    expect((await save(s.tokens.meena, 40, 60)).status).toBe(200);
    expect(await sheet(s.tokens.meena)).toMatchObject({ editsLeft: 0, locked: true });
  });

  it("says when the marks were entered and when they were last saved, and by whom", async () => {
    const { s, sheet, save } = await setUp();
    const before = Date.now();
    await save(s.tokens.meena, 40);
    const first = (await sheet(s.token)).entry!;
    expect(new Date(first.enteredAt).getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(first).toMatchObject({ enteredBy: "Meena Singh", editedBy: "Meena Singh" });
    expect(first.editedAt).toBe(first.enteredAt);
    await new Promise((r) => setTimeout(r, 20));
    await save(s.tokens.meena, 41);
    const second = (await sheet(s.token)).entry!;
    expect(second.enteredAt).toBe(first.enteredAt);
    expect(new Date(second.editedAt).getTime()).toBeGreaterThan(new Date(second.enteredAt).getTime());
  });

  it("is never locked for the school, which mends a mistake; its saves count, so a teacher finds the sheet already changed", async () => {
    const { s, sheet, save } = await setUp();
    for (const marks of [30, 31, 32, 33]) expect((await save(s.token, marks)).status).toBe(200);
    expect(await sheet(s.token)).toMatchObject({ limited: false, locked: false });
    // The teacher finds it entered and changed already.
    expect(await sheet(s.tokens.meena)).toMatchObject({ limited: true, editsLeft: 0, locked: true });
    expect((await save(s.tokens.meena, 44)).body.code).toBe("MARKS_LOCKED");
  });
});
