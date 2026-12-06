import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";
import { todayInIndia } from "../../students/schemas/students.schemas";

/**
 * When a diary can be changed (2026-12-06, the owner's rule, kept by the server so the website and the phone agree):
 * - a day gone by: written once, then it stays as it was written;
 * - today: written, then changed up to twice before the day ends (after midnight it is a day gone by);
 * - the date and time it was written (and last changed) is kept and shown, so the school sees when it was done.
 */

const today = todayInIndia();
const shift = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const yesterday = shift(today, -1);

type Unit = { classId: string; sectionId: string | null };
type Entry = { taught: string; writtenAt: string; editedAt: string } | null;
type Subject = { subjectName: string; entry: Entry; editsLeft: number; locked: boolean };

const write = (token: string, u: Unit, date: string, body: object) => request(app).put("/api/v1/classroom/diary").set(auth(token)).send({ ...u, date, ...body });
const dayOf = async (token: string, u: Unit, date: string) => {
  const res = await request(app).get(`/api/v1/classroom/diary?classId=${u.classId}&sectionId=${u.sectionId ?? "none"}&date=${date}`).set(auth(token));
  return res.body.data.subjects.find((x: Subject) => x.subjectName === "Mathematics") as Subject;
};

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a diary of a day gone by", () => {
  it("is written once; saving it again is refused and the first words stay", async () => {
    const s = await classroomSchool();
    expect((await write(s.tokens.meena, s.a, yesterday, { subjectId: s.maths, taught: "Fractions", homework: "" })).status).toBe(200);
    const again = await write(s.tokens.meena, s.a, yesterday, { subjectId: s.maths, taught: "Fractions, changed", homework: "" });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("DIARY_LOCKED");
    const subject = await dayOf(s.tokens.meena, s.a, yesterday);
    expect(subject.entry?.taught).toBe("Fractions");
    expect(subject).toMatchObject({ locked: true, editsLeft: 0 });
  });

  it("tells a day not written yet that it will have no change after the first save", async () => {
    const s = await classroomSchool();
    expect(await dayOf(s.tokens.meena, s.a, yesterday)).toMatchObject({ entry: null, locked: false, editsLeft: 0 });
  });

  it("is locked for the school too", async () => {
    const s = await classroomSchool();
    await write(s.tokens.meena, s.a, yesterday, { subjectId: s.maths, taught: "Fractions", homework: "" });
    expect((await write(s.token, s.a, yesterday, { subjectId: s.maths, taught: "x", homework: "" })).body.code).toBe("DIARY_LOCKED");
  });
});

describe("today's diary", () => {
  it("is written, then changed twice; the third change is refused", async () => {
    const s = await classroomSchool();
    expect(await dayOf(s.tokens.meena, s.a, today)).toMatchObject({ entry: null, locked: false, editsLeft: 2 });
    expect((await write(s.tokens.meena, s.a, today, { subjectId: s.maths, taught: "One", homework: "" })).status).toBe(200);
    expect(await dayOf(s.tokens.meena, s.a, today)).toMatchObject({ locked: false, editsLeft: 2 });
    expect((await write(s.tokens.meena, s.a, today, { subjectId: s.maths, taught: "Two", homework: "" })).status).toBe(200);
    expect(await dayOf(s.tokens.meena, s.a, today)).toMatchObject({ locked: false, editsLeft: 1 });
    expect((await write(s.tokens.meena, s.a, today, { subjectId: s.maths, taught: "Three", homework: "" })).status).toBe(200);
    expect(await dayOf(s.tokens.meena, s.a, today)).toMatchObject({ locked: true, editsLeft: 0 });
    const last = await write(s.tokens.meena, s.a, today, { subjectId: s.maths, taught: "Four", homework: "" });
    expect(last.status).toBe(409);
    expect(last.body.code).toBe("DIARY_LOCKED");
    expect((await dayOf(s.tokens.meena, s.a, today)).entry?.taught).toBe("Three");
  });
});

describe("when it was written", () => {
  it("keeps the time it was first written and the time it was last changed, on the teacher's day and the school's", async () => {
    const s = await classroomSchool();
    const before = Date.now();
    await write(s.tokens.meena, s.a, today, { subjectId: s.maths, taught: "One", homework: "" });
    const first = (await dayOf(s.tokens.meena, s.a, today)).entry!;
    expect(new Date(first.writtenAt).getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(first.editedAt).toBe(first.writtenAt);
    await new Promise((r) => setTimeout(r, 20));
    await write(s.tokens.meena, s.a, today, { subjectId: s.maths, taught: "Two", homework: "" });
    const second = (await dayOf(s.tokens.meena, s.a, today)).entry!;
    expect(second.writtenAt).toBe(first.writtenAt);
    expect(new Date(second.editedAt).getTime()).toBeGreaterThan(new Date(second.writtenAt).getTime());
  });
});
