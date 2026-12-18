import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";
import { clock } from "../../../utils/clock";
import { NotificationService } from "../../notifications/services/notification.service";

/**
 * The class teacher hands the class's attendance to another teacher, and so does the school (2026-12-18, owner: "kisi din class teacher nahi aaya to class
 * teacher kisi aur ko access de de, wo jise chune; aur admin bhi kisi teacher ko attendance ke liye permission de de"). Unlike the arrangement of an away
 * class teacher (timetable/attendanceCover.test.ts) nothing has to be marked first and the teacher needs no period in the class.
 * Today is Tuesday 10 November 2026, 09:00 in India. Meena Singh is the class teacher of Class 5 - A, Dev Patel teaches its English, Kiran Rao teaches nothing.
 */
const TODAY = "2026-11-10";
const YESTERDAY = "2026-11-09";
const TOMORROW = "2026-11-11";
const THIRD = "2026-11-12";
const AFTER = "2026-11-13";
const api = "/api/v1/classroom";

type School = Awaited<ReturnType<typeof classroomSchool>>;

const at = (date: string, time = "09:00") => vi.spyOn(clock, "now").mockReturnValue(new Date(`${date}T${time}:00+05:30`));
const access = (token: string, s: School, date = TODAY, unit: { classId: string; sectionId: string | null } = s.a) =>
  request(app)
    .get(`${api}/attendance/access`)
    .query({ classId: unit.classId, sectionId: unit.sectionId ?? "none", date })
    .set(auth(token));
const give = (token: string, s: School, teacherId: string | null, over: object = {}) =>
  request(app)
    .put(`${api}/attendance/access`)
    .set(auth(token))
    .send({ ...s.a, date: TODAY, teacherId, ...over });
const sheet = (token: string, s: School, date = TODAY, unit: { classId: string; sectionId: string | null } = s.a) =>
  request(app)
    .get(`${api}/attendance`)
    .query({ classId: unit.classId, sectionId: unit.sectionId ?? "none", date })
    .set(auth(token));
const save = (token: string, s: School, date = TODAY, unit: { classId: string; sectionId: string | null } = s.a) =>
  request(app).put(`${api}/attendance`).set(auth(token)).send({ ...unit, date, marks: [] });
const myClasses = async (token: string) => (await request(app).get(`${api}/my-classes`).set(auth(token))).body.data.items as { classId: string; coversToday: boolean }[];
const heard = async (token: string) => {
  await NotificationService.idle();
  const items = (await request(app).get("/api/v1/notifications").set(auth(token))).body.data.items as { kind: string; title: string; body: string }[];
  return items.filter((n) => n.kind === "timetable.substitute");
};
const canTake = async (token: string, s: School, date: string) => {
  at(date);
  const status = (await sheet(token, s, date)).status;
  at(TODAY);
  return status === 200;
};

beforeEach(async () => {
  await seedSuperAdmin();
  at(TODAY);
});
afterEach(() => vi.restoreAllMocks());

describe("the class teacher hands the day to a teacher they choose", () => {
  it("any teacher who can sign in may be chosen, one who teaches nothing there too: they take that day and no other", async () => {
    const s = await classroomSchool();
    expect((await sheet(s.tokens.kiran, s)).status).toBe(403);
    const made = await give(s.tokens.meena, s, s.kiran);
    expect(made.status, JSON.stringify(made.body)).toBe(200);
    expect(made.body.data.given).toEqual({ id: s.kiran, name: "Kiran Rao", until: null });
    expect((await sheet(s.tokens.kiran, s)).status).toBe(200);
    expect((await save(s.tokens.kiran, s)).status).toBe(200);
    expect((await sheet(s.tokens.kiran, s, YESTERDAY)).status).toBe(403);
    expect(await canTake(s.tokens.kiran, s, TOMORROW)).toBe(false);
    // The class is on their list for the day, and they hear of it.
    expect(await myClasses(s.tokens.kiran)).toEqual([expect.objectContaining({ classId: s.a.classId, coversToday: true })]);
    const [told] = await heard(s.tokens.kiran);
    expect(told.title).toMatch(/^You take the attendance of Class 5.* today$/);
    expect(told.body).toBe("in place of Meena Singh, the class teacher");
    // The class teacher keeps it too.
    expect((await save(s.tokens.meena, s)).status).toBe(200);
  });

  it("offers the teachers who can sign in and are there that day, never the class teacher", async () => {
    const s = await classroomSchool();
    const before = await access(s.tokens.meena, s);
    expect(before.status, JSON.stringify(before.body)).toBe(200);
    expect(before.body.data).toMatchObject({ classTeacher: { id: s.meena, name: "Meena Singh" }, given: null });
    expect(before.body.data.teachers).toEqual([
      { id: s.dev, name: "Dev Patel" },
      { id: s.kiran, name: "Kiran Rao" },
    ]);
    await request(app).put(`/api/v1/attendance/teachers/${s.dev}/day`).set(auth(s.token)).send({ date: TODAY, status: "absent" });
    expect((await access(s.tokens.meena, s)).body.data.teachers).toEqual([{ id: s.kiran, name: "Kiran Rao" }]);
    const refused = await give(s.tokens.meena, s, s.dev);
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe("TEACHER_NOT_AVAILABLE");
  });

  it("for some days at once; taking it back from a day leaves the days before", async () => {
    const s = await classroomSchool();
    const made = await give(s.tokens.meena, s, s.kiran, { toDate: THIRD });
    expect(made.status, JSON.stringify(made.body)).toBe(200);
    expect(made.body.data.given).toEqual({ id: s.kiran, name: "Kiran Rao", until: THIRD });
    for (const day of [TODAY, TOMORROW, THIRD]) expect(await canTake(s.tokens.kiran, s, day), day).toBe(true);
    expect(await canTake(s.tokens.kiran, s, AFTER)).toBe(false);
    expect((await heard(s.tokens.kiran)).map((n) => n.title)).toEqual([expect.stringMatching(/from 10 Nov to 12 Nov$/)]);

    const off = await give(s.tokens.meena, s, null, { date: TOMORROW });
    expect(off.status, JSON.stringify(off.body)).toBe(200);
    expect(off.body.data.given).toBeNull();
    expect(await canTake(s.tokens.kiran, s, TODAY)).toBe(true);
    expect(await canTake(s.tokens.kiran, s, TOMORROW)).toBe(false);
    expect(await canTake(s.tokens.kiran, s, THIRD)).toBe(false);
  });

  it("choosing another teacher moves it; taking it back shuts it", async () => {
    const s = await classroomSchool();
    await give(s.tokens.meena, s, s.dev);
    expect((await give(s.tokens.meena, s, s.kiran)).status).toBe(200);
    expect((await sheet(s.tokens.dev, s)).status).toBe(403);
    expect((await sheet(s.tokens.kiran, s)).status).toBe(200);
    expect((await give(s.tokens.meena, s, null)).status).toBe(200);
    expect((await sheet(s.tokens.kiran, s)).status).toBe(403);
    expect((await heard(s.tokens.kiran)).map((n) => n.title)).toEqual(expect.arrayContaining([expect.stringMatching(/taken off today$/)]));
  });

  it("stays when the class teacher is marked present afterwards: it was given on purpose", async () => {
    const s = await classroomSchool();
    await give(s.tokens.meena, s, s.kiran);
    const came = await request(app).put(`/api/v1/attendance/teachers/${s.meena}/day`).set(auth(s.token)).send({ date: TODAY, status: "present", time: "08:30" });
    expect(came.status, JSON.stringify(came.body)).toBe(200);
    await NotificationService.idle();
    expect((await sheet(s.tokens.kiran, s)).status).toBe(200);
  });
});

describe("the school gives it too", () => {
  it("to any teacher, nobody marked absent: the teacher takes it, the school still only looks", async () => {
    const s = await classroomSchool();
    const made = await give(s.token, s, s.dev);
    expect(made.status, JSON.stringify(made.body)).toBe(200);
    expect((await save(s.tokens.dev, s)).status).toBe(200);
    expect((await save(s.token, s)).status).toBe(403);
  });

  it("for a class that has no class teacher", async () => {
    const s = await classroomSchool();
    const made = await give(s.token, s, s.kiran, { ...s.one });
    expect(made.status, JSON.stringify(made.body)).toBe(200);
    expect(made.body.data).toMatchObject({ classTeacher: null, given: { id: s.kiran } });
    expect((await save(s.tokens.kiran, s, TODAY, s.one)).status).toBe(200);
    expect((await heard(s.tokens.kiran))[0].body).toBe("given by the school");
  });

  it("the school's day page says whom it is with, and that the reader may give it", async () => {
    const s = await classroomSchool();
    await give(s.token, s, s.kiran);
    const day = (await request(app).get(`/api/v1/attendance/students/day?date=${TODAY}`).set(auth(s.token))).body.data;
    expect(day.canGive).toBe(true);
    const five = day.groups.find((g: { classId: string }) => g.classId === s.a.classId);
    expect(five.given).toEqual({ id: s.kiran, name: "Kiran Rao", until: null });
    const one = day.groups.find((g: { classId: string }) => g.classId === s.one.classId);
    expect(one.given).toBeUndefined();
    // For more days than one, the last is said too, as the class's own sheet says it.
    await give(s.token, s, s.kiran, { toDate: THIRD });
    const run = (await request(app).get(`/api/v1/attendance/students/day?date=${TODAY}`).set(auth(s.token))).body.data;
    expect(run.groups.find((g: { classId: string }) => g.classId === s.a.classId).given).toEqual({ id: s.kiran, name: "Kiran Rao", until: THIRD });
    // A day that is over has nothing to give.
    const past = (await request(app).get(`/api/v1/attendance/students/day?date=${YESTERDAY}`).set(auth(s.token))).body.data;
    expect(past.canGive).toBeUndefined();
  });
});

describe("the others hear of it", () => {
  it("given by the class teacher: the school hears; taken back: it hears that too", async () => {
    const s = await classroomSchool();
    await give(s.tokens.meena, s, s.kiran);
    const [given] = await heard(s.token);
    expect(given.title).toMatch(/^Meena Singh gave the attendance of Class 5.* to Kiran Rao$/);
    expect(given.body).toBe("today");
    await give(s.tokens.meena, s, null);
    expect((await heard(s.token)).map((n) => n.title)).toEqual(expect.arrayContaining([expect.stringMatching(/^Meena Singh took back the attendance of Class 5.* from Kiran Rao$/)]));
    // The class teacher did it themselves: nothing comes back to them.
    expect(await heard(s.tokens.meena)).toEqual([]);
  });

  it("given by the school: the class teacher hears", async () => {
    const s = await classroomSchool();
    await give(s.token, s, s.dev, { toDate: THIRD });
    const [given] = await heard(s.tokens.meena);
    expect(given.title).toMatch(/^The school gave the attendance of Class 5.* to Dev Patel$/);
    expect(given.body).toBe("10 Nov to 12 Nov");
    await give(s.token, s, null);
    expect((await heard(s.tokens.meena)).map((n) => n.title)).toEqual(expect.arrayContaining([expect.stringMatching(/^The school took back the attendance of Class 5.* from Dev Patel$/)]));
    expect(await heard(s.token)).toEqual([]);
  });

  it("saving the same again tells nobody a second time", async () => {
    const s = await classroomSchool();
    await give(s.tokens.meena, s, s.kiran);
    await give(s.tokens.meena, s, s.kiran);
    expect(await heard(s.token)).toHaveLength(1);
  });
});

describe("who may, and what is refused", () => {
  it("only the class teacher of the class and the school: not a subject teacher, not the teacher it was given to", async () => {
    const s = await classroomSchool();
    expect((await access(s.tokens.dev, s)).status).toBe(403);
    expect((await give(s.tokens.dev, s, s.kiran)).status).toBe(403);
    await give(s.tokens.meena, s, s.dev);
    // Dev takes it today, and cannot pass it on or take it from himself.
    expect((await give(s.tokens.dev, s, s.kiran)).status).toBe(403);
    expect((await give(s.tokens.dev, s, null)).status).toBe(403);
  });

  it("a class teacher the school took the taking of attendance from cannot hand it on", async () => {
    const s = await classroomSchool();
    const told = await request(app).put("/api/v1/permissions/class_teacher").set(auth(s.token)).send({ permissions: ["attendance.view"] });
    expect(told.status, JSON.stringify(told.body)).toBe(200);
    expect((await give(s.tokens.meena, s, s.kiran)).status).toBe(403);
  });

  it("a day that is over, a last day before the first, more than a month, the class teacher themselves, a stranger", async () => {
    const s = await classroomSchool();
    expect((await give(s.tokens.meena, s, s.kiran, { date: YESTERDAY })).status).toBe(400);
    expect((await give(s.tokens.meena, s, s.kiran, { toDate: YESTERDAY })).status).toBe(400);
    expect((await give(s.tokens.meena, s, s.kiran, { toDate: "2026-12-20" })).status).toBe(400);
    const own = await give(s.token, s, s.meena);
    expect(own.status).toBe(409);
    expect(own.body.code).toBe("ALREADY_THEIRS");
    expect((await give(s.tokens.meena, s, "0123456789abcdef01234567")).status).toBe(404);
  });

  it("the sheet says it may be given only to who may give it, and not for a day that is over", async () => {
    const s = await classroomSchool();
    expect((await sheet(s.tokens.meena, s)).body.data.handOver).toEqual({ given: null });
    expect((await sheet(s.token, s)).body.data.handOver).toEqual({ given: null });
    expect((await sheet(s.tokens.meena, s, YESTERDAY)).body.data.handOver).toBeUndefined();
    await give(s.tokens.meena, s, s.kiran);
    expect((await sheet(s.tokens.meena, s)).body.data.handOver).toEqual({ given: { id: s.kiran, name: "Kiran Rao", until: null } });
    expect((await sheet(s.tokens.kiran, s)).body.data.handOver).toBeUndefined();
  });
});

describe("the app: the teacher it was given to finds the class", () => {
  it("My class says which classes' attendance is theirs today, though they hold no post there", async () => {
    const s = await classroomSchool();
    const roster = async () => (await request(app).get(`${api}/my-class`).set(auth(s.tokens.kiran))).body.data;
    expect((await roster()).given).toBeUndefined();
    await give(s.tokens.meena, s, s.kiran);
    expect((await roster()).given).toEqual([{ classId: s.a.classId, sectionId: s.a.sectionId, label: expect.stringMatching(/Class 5/) }]);
  });
});
