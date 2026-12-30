import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { Types } from "mongoose";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";
import { graceOver } from "../../../test/grace";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { clock, instantAt } from "../../../utils/clock";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { SpecialDay } from "../../timetable/models/SpecialDay";
import { daysAfter } from "../services/diaryRules";

/**
 * When a diary can be changed (2026-12-06, the owner's rule, kept by the server so the website and the phone agree):
 * - 2026-12-29: changed for 15 minutes by who wrote it, then with a request the admin accepted (docs/requests.md);
 * - 2026-12-08: class work any time; homework only until the next school day begins (Saturday's on Sunday morning, not on Monday); a
 *   holiday, a Sunday or a special day with no classes or a function in between keeps it open;
 * - the date and time it was written (and last changed) is kept and shown, so the school sees when it was done.
 */

const today = todayInIndia();

type Unit = { classId: string; sectionId: string | null };
type Entry = { taught: string; writtenAt: string; editedAt: string } | null;
type Subject = { subjectName: string; entry: Entry; homeworkOpen: boolean };

const write = (token: string, u: Unit, date: string, body: object) => request(app).put("/api/v1/classroom/diary").set(auth(token)).send({ ...u, date, ...body });
const dayOf = async (token: string, u: Unit, date: string) => {
  const res = await request(app).get(`/api/v1/classroom/diary?classId=${u.classId}&sectionId=${u.sectionId ?? "none"}&date=${date}`).set(auth(token));
  return res.body.data.subjects.find((x: Subject) => x.subjectName === "Mathematics") as Subject;
};

beforeEach(async () => {
  await seedSuperAdmin();
});

/** A week of November 2026: Sat 21, Sun 22, Mon 23 (school), Tue 24 (the school's holiday in one test), Wed 25. */
const SAT = "2026-11-21";
const SUN = "2026-11-22";
const MON = "2026-11-23";
const TUE = "2026-11-24";
const WED = "2026-11-25";
const on = (day: string) => vi.spyOn(clock, "now").mockReturnValue(instantAt(day, 9 * 60));

describe("a day gone by (2026-12-08): class work any time, homework until the next school day", () => {
  afterEach(() => vi.restoreAllMocks());

  it("counts the days after the day, up to today", () => {
    expect(daysAfter(SAT, MON)).toEqual([SUN, MON]);
    expect(daysAfter(SAT, SAT)).toEqual([]);
  });

  it("Saturday's homework is written and changed on Sunday morning, as on the day", async () => {
    const s = await classroomSchool();
    on(SUN);
    expect(await dayOf(s.tokens.meena, s.a, SAT)).toMatchObject({ entry: null, homeworkOpen: true });
    expect((await write(s.tokens.meena, s.a, SAT, { subjectId: s.maths, taught: "Fractions", homework: "Page 4" })).status).toBe(200);
    expect((await write(s.tokens.meena, s.a, SAT, { subjectId: s.maths, taught: "Fractions", homework: "Page 5" })).status).toBe(200);
    expect(await dayOf(s.tokens.meena, s.a, SAT)).toMatchObject({ entry: { homework: "Page 5", changes: 1 }, homeworkOpen: true });
  });

  it("on Monday (a school day) Saturday's homework is closed, for the school too; its class work can still be written", async () => {
    const s = await classroomSchool();
    on(SUN);
    await write(s.tokens.meena, s.a, SAT, { subjectId: s.maths, taught: "Fractions", homework: "Page 4" });
    on(MON);
    expect(await dayOf(s.tokens.meena, s.a, SAT)).toMatchObject({ homeworkOpen: false });
    const late = await write(s.tokens.meena, s.a, SAT, { subjectId: s.maths, taught: "Fractions", homework: "Page 6" });
    expect(late.status).toBe(409);
    expect(late.body.code).toBe("HOMEWORK_CLOSED");
    expect((await write(s.token, s.a, SAT, { subjectId: s.maths, taught: "Fractions", homework: "" })).body.code).toBe("HOMEWORK_CLOSED");
    // The class work changes; the homework stays as it was.
    expect((await write(s.tokens.meena, s.a, SAT, { subjectId: s.maths, taught: "Fractions and halves", homework: "Page 4" })).status).toBe(200);
    expect((await dayOf(s.tokens.meena, s.a, SAT)).entry).toMatchObject({ taught: "Fractions and halves" });
  });

  it("class work of days ago is written all at once (no time on the day), but no new homework", async () => {
    const s = await classroomSchool();
    on(WED);
    expect((await write(s.tokens.meena, s.a, SAT, { subjectId: s.maths, taught: "Numbers", homework: "" })).status).toBe(200);
    expect((await write(s.tokens.meena, s.a, MON, { subjectId: s.maths, taught: "Place value", homework: "" })).status).toBe(200);
    expect((await write(s.tokens.dev, s.a, MON, { subjectId: s.english, taught: "Poem", homework: "Learn it" })).body.code).toBe("HOMEWORK_CLOSED");
  });

  it("a holiday after the day keeps its homework open (Monday's on the Tuesday holiday), and the school day after closes it", async () => {
    const s = await classroomSchool();
    const holiday = await request(app).post("/api/v1/classroom/calendar").set(auth(s.token)).send({ kind: "holiday", title: "Foundation day", startDate: TUE, endDate: TUE });
    expect(holiday.status, JSON.stringify(holiday.body)).toBeLessThan(300);
    on(TUE);
    expect((await write(s.tokens.meena, s.a, MON, { subjectId: s.maths, taught: "Place value", homework: "Page 9" })).status).toBe(200);
    on(WED);
    expect((await write(s.tokens.meena, s.a, MON, { subjectId: s.maths, taught: "Place value", homework: "Page 10" })).body.code).toBe("HOMEWORK_CLOSED");
  });

  it("a special day with no classes or a function for the class keeps the homework open; one for another class does not", async () => {
    const s = await classroomSchool();
    const year = await AcademicYear.findOne({ tenantId: new Types.ObjectId(s.tenantId), status: "active" }).lean();
    const special = (classIds: string[]) => SpecialDay.create({ tenantId: s.tenantId, academicYearId: year!._id, date: MON, title: "Annual day", classIds, slots: [] });
    on(MON);
    // Only Class 1 had no classes that Monday: Class 5 had school.
    const other = await special([s.class1.id]);
    expect((await write(s.tokens.meena, s.a, SAT, { subjectId: s.maths, taught: "Fractions", homework: "Page 4" })).body.code).toBe("HOMEWORK_CLOSED");
    await SpecialDay.deleteOne({ _id: other._id, tenantId: s.tenantId });
    await special([s.class5.id]);
    expect((await write(s.tokens.meena, s.a, SAT, { subjectId: s.maths, taught: "Fractions", homework: "Page 4" })).status).toBe(200);
  });
});

describe("today's diary", () => {
  it("is changed as often as needed for 15 minutes; then one half needs an accepted request, and the empty half is still free", async () => {
    const s = await classroomSchool();
    const say = (taught: string, homework = "") => write(s.tokens.meena, s.a, today, { subjectId: s.maths, taught, homework });
    expect(await dayOf(s.tokens.meena, s.a, today)).toMatchObject({ entry: null });
    for (const words of ["One", "Two", "Three", "Four"]) expect((await say(words)).status).toBe(200);
    expect((await dayOf(s.tokens.meena, s.a, today)).entry).toMatchObject({ taught: "Four", changes: 3, halves: { taught: { given: true, changeableUntil: expect.any(String) }, homework: { given: false } } });
    await graceOver();
    const late = await say("Five");
    expect([late.status, late.body.code]).toEqual([409, "CHANGE_NEEDS_REQUEST"]);
    // The homework was never given: giving it now is free, and its own 15 minutes begin.
    expect((await say("Four", "Page 4")).status).toBe(200);
    expect((await say("Four", "Page 5")).status).toBe(200);
    const { id } = (await dayOf(s.tokens.meena, s.a, today)).entry as unknown as { id: string };
    const asked = await request(app).post("/api/v1/requests").set(auth(s.tokens.meena)).send({ kind: "diary_entry", targetId: id, part: "taught", reason: "Wrong words" });
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    expect((await request(app).post(`/api/v1/requests/${asked.body.data.id}/decide`).set(auth(s.token)).send({ approve: true })).status).toBe(200);
    expect((await say("Five", "Page 5")).status).toBe(200);
    expect((await say("Six", "Page 5")).body.code).toBe("CHANGE_NEEDS_REQUEST");
    expect((await dayOf(s.tokens.meena, s.a, today)).entry?.taught).toBe("Five");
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
