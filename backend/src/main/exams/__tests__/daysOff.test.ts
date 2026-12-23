import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { ClassTest } from "../../classroom/models/ClassWork";
import { Enrolment } from "../../students/models/Enrolment";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { schoolDayOnOrBefore } from "../../../test/schoolDay";
import { addTiming, auth } from "../../../test/timetable";
import { NotificationService } from "../../notifications/services/notification.service";
import { todayInIndia } from "../../students/schemas/students.schemas";

/**
 * A day without school is one rule for exams, papers and class tests (2026-12-13, the owner, points 7 to 12 of the list): a Sunday, a
 * holiday, a special day without classes, or the school's weekly off. Also: who hears of a holiday declared on a test's day, the count of
 * marks after a child leaves, and no new exam of the kind "Class test".
 */
const exams = "/api/v1/exams";
const api = "/api/v1/classroom";
const tests = `${api}/tests`;

/** The first day of a weekday (1 Monday ... 6 Saturday) that is at least a week ahead. */
const next = (weekday: number, weeks = 0) => {
  const d = new Date(`${todayInIndia()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 7);
  while (d.getUTCDay() !== weekday) d.setUTCDate(d.getUTCDate() + 1);
  d.setUTCDate(d.getUTCDate() + 7 * weeks);
  return d.toISOString().slice(0, 10);
};
/** `n` days after `day`. */
const plus = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const short = (day: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

type School = Awaited<ReturnType<typeof classroomSchool>>;
const setTest = (s: School, date: string, over: object = {}) => request(app).post(tests).set(auth(s.tokens.dev)).send({ ...s.a, subjectId: s.english, date, topic: "Poems", maxMarks: 20, ...over });
const holiday = (s: School, startDate: string, title = "Heavy rain") => request(app).post(`${api}/calendar`).set(auth(s.token)).send({ title, kind: "holiday", startDate });
const specialDay = (s: School, date: string, over: object = {}) => request(app).post("/api/v1/timetable/special-days").set(auth(s.token)).send({ title: "Annual Function", date, classIds: [], slots: [], ...over });
const exam = (s: School, startDate: string, over: object = {}) => request(app).post(exams).set(auth(s.token)).send({ name: "Unit Test 1", type: "unit_test", startDate, endDate: next(5, 3), ...over });
const paper = (s: School, examId: string, date: string) =>
  request(app).post(`${exams}/${examId}/papers`).set(auth(s.token)).send({ classIds: [s.class5.id], papers: [{ subjectId: s.english, date, startTime: "09:00", durationMinutes: 60 }] });
const bell = async (token: string) => {
  await NotificationService.idle();
  return (await request(app).get("/api/v1/notifications").set(auth(token))).body.data.items as { kind: string; title: string; body: string }[];
};
const allTests = async (s: School) => (await request(app).get(`${tests}/all`).set(auth(s.tokens.dev))).body.data.items as { id: string; holiday: string | null; marked: number; children: number; hasMarks: boolean }[];
const daysOff = async (s: School, query: object, token = s.tokens.dev) => request(app).get(`${api}/days-off`).query(query).set(auth(token));

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("the school's weekly off", () => {
  it("takes no class test, no paper and no first or last day of an exam", async () => {
    const s = await classroomSchool();
    await addTiming(s.token); // Monday to Friday
    const saturday = next(6);
    const words = `${short(saturday)} is a weekly off`;

    const test = await setTest(s, saturday);
    expect([test.status, test.body.code, test.body.message]).toEqual([409, "NOT_A_SCHOOL_DAY", `${words}: choose another day for the test.`]);

    const scheduled = await exam(s, saturday);
    expect(scheduled.body.details).toEqual([{ path: "startDate", message: `${words}: choose another day` }]);

    const id = (await exam(s, next(1))).body.data.id;
    // A Saturday inside the exam's days (the first Saturday can come before its Monday start, and then the day is refused as outside the exam, not as a day off).
    const put = await paper(s, id, next(6, 1));
    expect([put.status, put.body.code]).toEqual([409, "PAPER_ON_WEEKLY_OFF"]);
    // A Tuesday inside the exam's days (the next one by the calendar can come before its Monday start).
    expect((await paper(s, id, next(2, 1))).status).toBe(201);
  });

  it("is each class's own: a class with its own Saturday has school then", async () => {
    const s = await classroomSchool();
    await addTiming(s.token);
    await addTiming(s.token, { name: "Saturday", days: [6], scope: "only", classIds: [s.class5.id] });
    expect((await setTest(s, next(6))).status).toBe(201);
  });

  it("is only Sunday while the school has set no timing", async () => {
    const s = await classroomSchool();
    expect((await setTest(s, next(6))).status).toBe(201);
  });
});

describe("a special day without classes", () => {
  it("takes no paper, as it takes no class test", async () => {
    const s = await classroomSchool();
    const first = next(1);
    const day = plus(first, 2); // the Wednesday of the exam's first week: a paper stands inside the exam's days, never before or after them
    const id = (await exam(s, first)).body.data.id;
    expect((await specialDay(s, day)).status).toBe(201);
    const put = await paper(s, id, day);
    expect([put.status, put.body.code, put.body.message]).toEqual([409, "PAPER_ON_NO_CLASSES", `${short(day)} has no classes (Annual Function): choose another day`]);
    expect((await setTest(s, day)).body.code).toBe("NOT_A_SCHOOL_DAY");
    expect((await exam(s, day, { name: "Unit Test 2" })).status).toBe(400);
  });
});

describe("a day declared off after a test was set", () => {
  it("is said on the test, and its subject's teacher hears of it", async () => {
    const s = await classroomSchool();
    const day = next(3);
    const id = (await setTest(s, day)).body.data.id;
    expect((await allTests(s))[0].holiday).toBeNull();

    expect((await holiday(s, day)).status).toBe(201);
    expect((await allTests(s))[0].holiday).toBe("Heavy rain");
    expect((await request(app).get(`${tests}/${id}`).set(auth(s.tokens.dev))).body.data.holiday).toBe("Heavy rain");
    expect((await request(app).get(tests).query({ ...s.a }).set(auth(s.tokens.dev))).body.data.items[0].holiday).toBe("Heavy rain");
    expect((await request(app).get(`/api/v1/parent/children/${s.asha.id}/tests`).set(auth(s.tokens.ravi))).body.data.upcoming[0].holiday).toBe("Heavy rain");
    const told = (await bell(s.tokens.dev)).filter((n) => n.kind === "test.holiday");
    expect(told).toEqual([expect.objectContaining({ title: "Change the day of your English test for Class 5", body: `${short(day)} is now a holiday (Heavy rain)` })]);
    expect((await bell(s.tokens.meena)).filter((n) => n.kind === "test.holiday")).toHaveLength(0);
  });

  it("the same for a special day without classes, and for the teacher's own list only when the day really changes", async () => {
    const s = await classroomSchool();
    const day = next(3);
    await setTest(s, day);
    const made = (await specialDay(s, day)).body.data.id;
    expect((await allTests(s))[0].holiday).toBe("Annual Function");
    await request(app).patch(`/api/v1/timetable/special-days/${made}`).set(auth(s.token)).send({ title: "Annual Day", date: day, classIds: [], slots: [] });
    expect((await bell(s.tokens.dev)).filter((n) => n.kind === "test.holiday")).toHaveLength(1);
  });
});

describe("the marks of a test after a child leaves", () => {
  it("counts only the children who are in the class now", async () => {
    const s = await classroomSchool();
    const id = (await setTest(s, schoolDayOnOrBefore(todayInIndia()))).body.data.id;
    await ClassTest.updateOne({ _id: id, tenantId: s.tenantId }, { $set: { marks: [{ studentId: s.asha.id, marks: 12, absent: false }, { studentId: s.kabir.id, marks: 15, absent: false }] } });
    await Enrolment.deleteOne({ tenantId: s.tenantId, studentId: s.kabir.id });
    const [row] = await allTests(s);
    expect([row.marked, row.children, row.hasMarks]).toEqual([1, 1, true]);
    const own = (await request(app).get(tests).query({ ...s.a }).set(auth(s.tokens.dev))).body.data.items[0];
    expect([own.marked, own.hasMarks]).toEqual([1, true]);
    expect((await request(app).get(`${tests}/${id}`).set(auth(s.tokens.dev))).body.data.marked).toBe(1);
  });
});

describe("the days without school, for the calendars of the forms", () => {
  it("lists them from today with the reason, for a class or for the whole school", async () => {
    const s = await classroomSchool();
    await addTiming(s.token);
    await holiday(s, next(2), "Founders Day");
    const res = await daysOff(s, { classId: s.class5.id });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const items = res.body.data.items as { date: string; reason: string }[];
    expect(items.every((d) => d.date >= todayInIndia())).toBe(true);
    expect(items).toContainEqual(expect.objectContaining({ date: next(6), reason: "Weekly off" }));
    expect(items).toContainEqual(expect.objectContaining({ date: next(0), reason: "Sunday" }));
    expect(items).toContainEqual(expect.objectContaining({ date: next(2), reason: "Founders Day" }));
    // 2026-12-18: every day also comes with its words, for the date line of a form.
    expect(items.every((d) => typeof (d as { message?: string }).message === "string" && (d as { message?: string }).message!.length > 0)).toBe(true);
    expect(items.some((d) => d.date === next(1))).toBe(false);
    expect((await daysOff(s, {}, s.tokens.admin)).status).toBe(200);
    expect((await daysOff(s, {}, s.tokens.ravi)).status).toBe(403);
  });
});

describe("the kind Class test", () => {
  it("is not offered to a new exam: class tests are the teacher's", async () => {
    const s = await classroomSchool();
    const made = await exam(s, next(1), { type: "class_test" });
    expect(made.body.details).toEqual([{ path: "type", message: "Teachers add class tests under Class tests: choose another kind" }]);
    const unit = (await exam(s, next(1))).body.data.id;
    expect((await request(app).patch(`${exams}/${unit}`).set(auth(s.token)).send({ type: "class_test" })).status).toBe(400);
  });
});
