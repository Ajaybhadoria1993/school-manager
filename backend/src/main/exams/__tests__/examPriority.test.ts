import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { addTiming, auth } from "../../../test/timetable";
import { clock } from "../../../utils/clock";

/**
 * The exam has priority on its day, only for the classes that write it (2026-12-03, user: "exam ke time exam ki timing priority rahe, fir usually
 * jo time set rakha hai wahi rahe; jis class ka exam hai uski; baaki classes normal, wahan disturb na ho"). A class with a paper of a full exam
 * has no regular lessons that day: its teachers are free of them (no class work expected, no arrangement needed), every other class runs as usual,
 * and the usual timetable is not changed. A teacher on exam duty is busy for the paper's time. Today is Tuesday 10 November 2026.
 *
 * The school day: periods at 08:30, 09:10, 09:50, lunch 10:30, then 11:00 onwards. Class 5 - A: Maths (Meena) Tuesday period 1, English (Dev)
 * Tuesday period 2 and Wednesday period 1. Class 1: English (Dev) Tuesday period 3.
 */
const TODAY = "2026-11-10";
const TOMORROW = "2026-11-11";
const TUESDAY = 2;
const API = "/api/v1";

const publish = (token: string, unit: object) => request(app).post(`${API}/timetable/grid/publish`).set(auth(token)).send(unit);
const grid = async (token: string, unit: object, cells: object[]) => {
  const res = await request(app).put(`${API}/timetable/grid`).set(auth(token)).send({ ...unit, cells });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
};

interface Lesson {
  label: string;
  subjectName: string;
  exam?: string;
  inPlaceOf?: string;
}
interface Row {
  kind: string;
  period: number | null;
  lessons: Lesson[];
}
const lines = (rows: Row[]) => rows.filter((r) => r.kind === "period").flatMap((r) => r.lessons.map((l) => `${r.period} ${l.label} ${l.subjectName}${l.exam ? ` [${l.exam}]` : ""}`));

async function ready() {
  const s = await classroomSchool();
  await addTiming(s.token);
  await grid(s.token, s.a, [
    { day: TUESDAY, period: 1, lessons: [{ subjectId: s.maths }] },
    { day: TUESDAY, period: 2, lessons: [{ subjectId: s.english }] },
    { day: 3, period: 1, lessons: [{ subjectId: s.english }] },
  ]);
  expect((await publish(s.token, s.a)).status).toBe(200);
  const given = await request(app).put(`${API}/subjects/allotments`).set(auth(s.token)).send({ ...s.one, rows: [{ subjectId: s.english, periodsPerWeek: 4, teacherId: s.dev }] });
  expect(given.status, JSON.stringify(given.body)).toBe(200);
  await grid(s.token, s.one, [{ day: TUESDAY, period: 3, lessons: [{ subjectId: s.english }] }]);
  expect((await publish(s.token, s.one)).status).toBe(200);

  /** An exam of Class 5 only: Mathematics today, 9:00 to 12:00. */
  const exam = async (over: { type?: string; reportBefore?: number | null } = {}) => {
    const made = await request(app)
      .post(`${API}/exams`)
      .set(auth(s.token))
      .send({ name: "Half-Yearly Exam", type: over.type ?? "half_yearly", startDate: TODAY, endDate: "2026-11-20", reportBefore: over.reportBefore === undefined ? 30 : over.reportBefore });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const added = await request(app)
      .post(`${API}/exams/${made.body.data.id}/papers`)
      .set(auth(s.token))
      .send({ classIds: [s.class5.id], papers: [{ subjectId: s.maths, date: TODAY, startTime: "09:00", durationMinutes: 180 }] });
    expect(added.status, JSON.stringify(added.body)).toBe(201);
    return made.body.data as { id: string };
  };
  const duty = async (examId: string, teacherId: string) => {
    await request(app).post(`${API}/exams/${examId}/rooms`).set(auth(s.token)).send({ room: "Room 101", ...s.a, fromRoll: 1, toRoll: 30 });
    const put = await request(app).put(`${API}/exams/${examId}/duties`).set(auth(s.token)).send({ room: "Room 101", teacherIds: [teacherId] });
    expect(put.status, JSON.stringify(put.body)).toBe(200);
  };
  const myDay = async (token: string, date = TODAY) => {
    const res = await request(app).get(`${API}/timetable/my-day?date=${date}`).set(auth(token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data as { rows: Row[]; exams: object[]; duties: object[] };
  };
  const diary = async (token: string) => {
    const res = await request(app).get(`${API}/classroom/day-diary?view=mine&date=${TODAY}`).set(auth(token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return (res.body.data.items as { classLabel: string; subjectName: string; due: boolean }[]).map((i) => `${i.classLabel} ${i.subjectName} ${i.due ? "due" : "not due"}`).sort();
  };
  const arrangement = async () => (await request(app).get(`${API}/timetable/arrangements?date=${TODAY}`).set(auth(s.token))).body.data;
  const absent = (teacherId: string) => request(app).put(`${API}/attendance/teachers/${teacherId}/day`).set(auth(s.token)).send({ date: TODAY, status: "absent" });
  return { s, exam, duty, myDay, diary, arrangement, absent };
}

beforeEach(async () => {
  await seedSuperAdmin();
  vi.spyOn(clock, "now").mockReturnValue(new Date(`${TODAY}T08:00:00+05:30`));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("a class writing a full exam", () => {
  it("has no regular lesson that day in its teacher's day, which says the exam and the time to come; other classes stay as usual", async () => {
    const { s, exam, myDay } = await ready();
    await exam();
    const day = await myDay(s.tokens.dev);
    expect(lines(day.rows)).toEqual(["2 Class 5 English [Half-Yearly Exam]", "3 Class 1 English"]);
    expect(day.exams).toEqual([
      {
        classId: s.a.classId,
        sectionId: s.a.sectionId,
        label: "Class 5",
        names: ["Half-Yearly Exam"],
        startTime: "09:00",
        endTime: "12:00",
        reportTime: "08:30",
        papers: [{ subject: "Mathematics", startTime: "09:00", endTime: "12:00" }],
      },
    ]);
    // The class teacher with no period at that time still reads that their class is writing.
    expect((await myDay(s.tokens.meena)).exams).toHaveLength(1);
    // A teacher with nothing to do with the class does not.
    expect((await myDay(s.tokens.kiran)).exams).toEqual([]);

    // The next day has no paper of the class: a day as usual. The week itself is the same.
    expect(lines((await myDay(s.tokens.dev, TOMORROW)).rows)).toEqual(["1 Class 5 English"]);
    const week = (await request(app).get(`${API}/timetable/my-week`).set(auth(s.tokens.dev))).body.data;
    expect(lines(week.days[1].rows)).toEqual(["2 Class 5 English", "3 Class 1 English"]);
  });

  it("asks no class work of that class that day, and needs no arrangement for it; the other class does", async () => {
    const { s, exam, diary, arrangement, absent } = await ready();
    expect(await diary(s.tokens.dev)).toEqual(["Class 1 English due", "Class 5 English due"]);
    await exam();
    expect(await diary(s.tokens.dev)).toEqual(["Class 1 English due", "Class 5 English not due"]);

    await absent(s.dev);
    const away = (await arrangement()).away as { teacher: { id: string }; lessons: { label: string }[] }[];
    expect(away.find((a) => a.teacher.id === s.dev)!.lessons.map((l) => l.label)).toEqual(["Class 1"]);
  });

  it("still lets the school give its attendance to another teacher when the class teacher is away", async () => {
    const { s, exam, arrangement, absent } = await ready();
    await exam();
    await absent(s.meena);
    const mine = ((await arrangement()).away as { teacher: { id: string }; lessons: object[]; attendance: { options: { id: string }[] }[] }[]).find((a) => a.teacher.id === s.meena)!;
    expect(mine.lessons).toEqual([]);
    expect(mine.attendance[0].options.map((o) => o.id)).toContain(s.dev);
  });

  it("is not changed by a test (a unit test goes on top of a day as usual)", async () => {
    const { s, exam, myDay, diary } = await ready();
    await exam({ type: "unit_test" });
    const day = await myDay(s.tokens.dev);
    expect(lines(day.rows)).toEqual(["2 Class 5 English", "3 Class 1 English"]);
    expect(day.exams).toEqual([]);
    expect(await diary(s.tokens.dev)).toEqual(["Class 1 English due", "Class 5 English due"]);
  });
});

describe("a teacher on exam duty", () => {
  it("reads the duty in their day, with the room and the time to come", async () => {
    const { s, exam, duty, myDay } = await ready();
    const made = await exam();
    await duty(made.id, s.kiran);
    expect((await myDay(s.tokens.kiran)).duties).toEqual([{ examId: made.id, examName: "Half-Yearly Exam", room: "Room 101", startTime: "09:00", endTime: "12:00", reportTime: "08:30", with: [] }]);
    expect((await myDay(s.tokens.kiran, TOMORROW)).duties).toEqual([]);
  });

  it("is not offered as free for a lesson during the paper", async () => {
    const { s, exam, duty, arrangement, absent } = await ready();
    const made = await exam();
    await absent(s.dev);
    const free = async () => {
      const away = (await arrangement()).away as { teacher: { id: string }; lessons: { label: string; free: { id: string }[] }[] }[];
      return away.find((a) => a.teacher.id === s.dev)!.lessons[0].free.map((f) => f.id);
    };
    expect(await free()).toContain(s.kiran);
    await duty(made.id, s.kiran);
    expect(await free()).not.toContain(s.kiran);
  });
});
