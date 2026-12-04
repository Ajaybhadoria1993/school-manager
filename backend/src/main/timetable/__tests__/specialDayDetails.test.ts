import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { clock } from "../../../utils/clock";
import { schoolDays } from "../../attendance/services/schoolDays";
import { Notification } from "../../notifications/models/Notification";
import { NotificationService } from "../../notifications/services/notification.service";
import { classroomSchool } from "../../../test/classroom";
import { addTiming, auth } from "../../../test/timetable";

/**
 * A special day as the school says it (2026-12-04, user: annual function, 15 Aug, a PTM, half day classes and half day dance practice): the classes'
 * rows or none, a program with its hours, a note for the parents and money to bring; shown on the calendar, the dashboard and the parents' app.
 * Today is Tuesday 10 November 2026; the school's day is 08:30 to 14:20, Monday to Friday.
 */
const TODAY = "2026-11-10";
const API = "/api/v1";
const ROWS = [
  { kind: "period", start: "08:30", end: "09:10" },
  { kind: "period", start: "09:10", end: "09:50" },
];
const SHORT = [
  { kind: "period", start: "08:30", end: "09:00" },
  { kind: "period", start: "09:00", end: "09:30" },
];
const FUNCTION = { name: "Annual function", start: "09:00", end: "12:00" };
const MONEY = { amount: 500, purpose: "Dance costume", dueDate: "2026-11-09" };

const at = (day: string) => vi.spyOn(clock, "now").mockReturnValue(new Date(`${day}T09:00:00+05:30`));

beforeEach(async () => {
  await seedSuperAdmin();
  at(TODAY);
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function ready() {
  const s = await classroomSchool();
  await addTiming(s.token);
  const post = (body: object) => request(app).post(`${API}/timetable/special-days`).set(auth(s.token)).send(body);
  const patch = (id: string, body: object) => request(app).patch(`${API}/timetable/special-days/${id}`).set(auth(s.token)).send(body);
  const remove = (id: string) => request(app).delete(`${API}/timetable/special-days/${id}`).set(auth(s.token));
  const days = async (from: string, to: string) => schoolDays(s.tenantId, from, to);
  const pending = async () => ((await request(app).get(`${API}/attendance/students/today`).set(auth(s.token))).body.data.pending as { label: string }[]).map((p) => p.label);
  const take = () =>
    request(app)
      .put(`${API}/classroom/attendance`)
      .set(auth(s.tokens.meena))
      .send({ ...s.a, date: TODAY, marks: [{ studentId: s.asha.id, status: "present" }] });
  return { s, post, patch, remove, days, pending, take };
}

describe("a special day's program, note and money", () => {
  it("are saved and read back", async () => {
    const { post } = await ready();
    const res = await post({ date: "2026-11-12", title: "Annual day", slots: [], activity: FUNCTION, note: "Come in white dress", payment: { ...MONEY, dueDate: "2026-11-11" } });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data).toMatchObject({ activity: FUNCTION, note: "Come in white dress", payment: { amount: 500, purpose: "Dance costume", dueDate: "2026-11-11" } });
  });

  it("are all optional, and are taken away by a change that leaves them out", async () => {
    const { post, patch } = await ready();
    const made = await post({ date: "2026-11-12", title: "PTM", slots: ROWS });
    expect(made.body.data).toMatchObject({ activity: null, note: null, payment: null });
    const id = made.body.data.id as string;
    await patch(id, { date: "2026-11-12", title: "PTM", slots: ROWS, activity: FUNCTION, note: "Bring the diary", payment: { amount: 100, purpose: "Photo" } });
    const res = await patch(id, { date: "2026-11-12", title: "PTM", slots: ROWS });
    expect(res.body.data).toMatchObject({ activity: null, note: null, payment: null });
  });

  it("refuse a program that ends before it starts, no amount, no purpose and a pay-by day after the last day", async () => {
    const { post } = await ready();
    const base = { date: "2026-11-12", title: "Annual day", slots: [] };
    const first = async (extra: object) => {
      const res = await post({ ...base, ...extra });
      expect(res.status, JSON.stringify(res.body)).toBe(400);
      return (res.body.details as { path: string; message: string }[])[0].message;
    };
    expect(await first({ activity: { name: "Practice", start: "12:00", end: "09:00" } })).toBe("The program must end after it starts");
    expect(await first({ payment: { amount: 0, purpose: "Dress" } })).toBe("Enter the amount in rupees");
    expect(await first({ payment: { amount: 200, purpose: " " } })).toMatch(/what the money is for/i);
    expect(await first({ payment: { amount: 200, purpose: "Dress", dueDate: "2026-11-13" } })).toBe("The pay-by day cannot be after the special day");
  });

  it("are told to the families", async () => {
    const { s, post } = await ready();
    await NotificationService.idle();
    await Notification.deleteMany({ tenantId: s.tenantId });
    await post({ date: "2026-11-12", title: "Annual day", classIds: [s.a.classId], slots: [], activity: FUNCTION, note: "Come in white dress", payment: { amount: 500, purpose: "Dance costume", dueDate: "2026-11-11" } });
    await NotificationService.idle();
    const heard = await Notification.find({ tenantId: s.tenantId, kind: "timetable.special_day" }).lean();
    expect(heard.length).toBeGreaterThan(0);
    for (const words of ["No classes", "Annual function 09:00 to 12:00", "Pay Rs 500 for Dance costume by 11 Nov", "Come in white dress"]) expect(heard[0].body).toContain(words);
  });
});

describe("attendance on a special day", () => {
  it("no classes but a program, whole school: the teachers' day is the program's, the students' attendance is not taken", async () => {
    const { post, days, pending, take } = await ready();
    expect((await post({ date: TODAY, title: "Annual day", slots: [], activity: FUNCTION })).status).toBe(201);
    expect((await days(TODAY, TODAY))[0]).toMatchObject({ working: true, holiday: null, start: 540, end: 720 });
    expect(await pending()).toEqual([]);
    const res = await take();
    expect(res.status, JSON.stringify(res.body)).toBe(409);
    expect(res.body.message).toContain("No classes");
  });

  it("no classes and no program is a holiday for everyone, as before", async () => {
    const { post, days } = await ready();
    await post({ date: TODAY, title: "Shut", slots: [] });
    expect((await days(TODAY, TODAY))[0]).toMatchObject({ working: false, holiday: "Shut" });
  });

  it("classes and then a program: the teachers' day goes on till the program ends", async () => {
    const { post, days, take } = await ready();
    await post({ date: TODAY, title: "PTM", slots: ROWS, activity: { name: "PTM", start: "10:00", end: "15:30" } });
    expect((await days(TODAY, TODAY))[0]).toMatchObject({ working: true, start: 510, end: 930 });
    expect((await take()).status).toBe(200);
  });

  it("no classes for one class: it is not in the not-taken list and cannot be marked; the others are as usual", async () => {
    const { s, post, pending, take } = await ready();
    expect(await pending()).toHaveLength(2);
    await post({ date: TODAY, title: "Class trip", classIds: [s.a.classId], slots: [] });
    expect(await pending()).toEqual(["Class 1"]);
    expect((await take()).status).toBe(409);
  });
});

describe("where a special day is seen", () => {
  it("on the calendar, with the days it covers", async () => {
    const { s, post } = await ready();
    await post({ date: "2026-11-12", endDate: "2026-11-13", title: "Sports week", classIds: [s.a.classId], slots: ROWS });
    const of = async (token: string, query: string) => (await request(app).get(`${API}/classroom/calendar${query}`).set(auth(token))).body.data;
    const month = await of(s.token, "?from=2026-11-01&to=2026-11-30");
    expect(month.special).toHaveLength(1);
    expect(month.special[0]).toMatchObject({ title: "Sports week", date: "2026-11-12", endDate: "2026-11-13", classNames: ["Class 5"] });
    expect((await of(s.tokens.meena, "?from=2026-11-13&to=2026-11-30")).special).toHaveLength(1);
    expect((await of(s.token, "?from=2026-12-01&to=2026-12-31")).special).toEqual([]);
  });

  it("on the school's dashboard, among what is coming, with its hours", async () => {
    const { s, post } = await ready();
    await post({ date: TODAY, title: "Annual day", slots: [], activity: FUNCTION });
    const upcoming = (await request(app).get(`${API}/dashboard/school`).set(auth(s.token))).body.data.upcoming as { kind: string; title: string; detail?: string }[];
    expect(upcoming.find((u) => u.kind === "special")).toMatchObject({ title: "Annual day", detail: "Whole school · No classes · Annual function 09:00 to 12:00" });
  });

  it("in the parents' app: the school's own and their child's class, with the money; not another class's", async () => {
    const { s, post } = await ready();
    await post({ date: "2026-11-12", title: "Annual day", slots: [], activity: FUNCTION, note: "White dress", payment: { amount: 500, purpose: "Costume" } });
    await post({ date: "2026-11-13", title: "PTM", classIds: [s.class1.id], slots: ROWS });
    const of = async (token: string, childId: string) => (await request(app).get(`${API}/parent/children/${childId}/special-days`).set(auth(token)));
    const mine = await of(s.tokens.ravi, s.asha.id);
    expect(mine.status, JSON.stringify(mine.body)).toBe(200);
    expect(mine.body.data.items.map((d: { title: string }) => d.title)).toEqual(["Annual day"]);
    expect(mine.body.data.items[0]).toMatchObject({ note: "White dress", payment: { amount: 500, purpose: "Costume", dueDate: null }, activity: FUNCTION });
    expect((await of(s.tokens.anil, s.mira.id)).body.data.items.map((d: { title: string }) => d.title)).toEqual(["Annual day", "PTM"]);
    // Not their child.
    expect((await of(s.tokens.anil, s.asha.id)).status).toBe(404);
  });
});

describe("what was wrong before", () => {
  it("taking off days in a row that have begun leaves the days that are over as they were", async () => {
    const { post, remove, days } = await ready();
    const id = (await post({ date: TODAY, endDate: "2026-11-12", title: "Shut", slots: [] })).body.data.id as string;
    at("2026-11-11");
    expect((await remove(id)).status).toBe(200);
    expect((await days(TODAY, "2026-11-12")).map((d) => d.holiday)).toEqual(["Shut", null, null]);
  });

  it("changing days in a row that have begun changes them from today on", async () => {
    const { post, patch, days } = await ready();
    const id = (await post({ date: TODAY, endDate: "2026-11-12", title: "Shut", slots: [] })).body.data.id as string;
    at("2026-11-11");
    const res = await patch(id, { date: TODAY, endDate: "2026-11-12", title: "Half day", slots: ROWS });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ date: "2026-11-11", endDate: "2026-11-12", title: "Half day" });
    const read = await days(TODAY, "2026-11-12");
    expect(read.map((d) => d.holiday)).toEqual(["Shut", null, null]);
    expect(read.slice(1).map((d) => d.end)).toEqual([590, 590]);
  });

  it("a teacher sees a lesson of a class with other times once, at its time that day", async () => {
    const { s, post } = await ready();
    const grid = await request(app).put(`${API}/timetable/grid`).set(auth(s.token)).send({ ...s.a, cells: [{ day: 2, period: 2, lessons: [{ subjectId: s.english }] }] });
    expect(grid.status).toBe(200);
    expect((await request(app).post(`${API}/timetable/grid/publish`).set(auth(s.token)).send(s.a)).status).toBe(200);
    await post({ date: TODAY, title: "PTM", classIds: [s.a.classId], slots: SHORT });
    const rows = (await request(app).get(`${API}/timetable/my-week`).set(auth(s.tokens.dev))).body.data.today.rows as { start: string; end: string; period: number | null; lessons: unknown[] }[];
    const taught = rows.filter((r) => r.lessons.length > 0);
    expect(taught.map((r) => [r.start, r.end])).toEqual([["09:00", "09:30"]]);
    // The school's periods that run into it are not shown as free.
    expect(rows.filter((r) => r.lessons.length === 0 && r.start < "09:30" && r.end > "09:00")).toEqual([]);
  });

  it("a date outside the running academic year is refused", async () => {
    const { post } = await ready();
    const res = await post({ date: "2029-01-10", title: "Far", slots: [] });
    expect(res.status, JSON.stringify(res.body)).toBe(400);
    expect(res.body.details[0]).toMatchObject({ path: "date", message: expect.stringContaining("running academic year") });
  });
});
