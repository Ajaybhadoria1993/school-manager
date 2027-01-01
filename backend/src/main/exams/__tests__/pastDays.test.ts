import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { schoolDayAfter, schoolDayOnOrBefore } from "../../../test/schoolDay";
import { auth } from "../../../test/timetable";
import { todayInIndia } from "../../students/schemas/students.schemas";

/**
 * No exam and no class test is put on a day that has passed (2026-12-13, the owner: "aaj 13 hai to aaj se aage ki date select kar paau, piche ki
 * nahi"): a day being set or moved is today or later; a paper whose day has passed is not changed at all (2026-12-31). The other suites write their
 * exams on fixed days and run with the rule off (PAST_EXAM_DAYS in vitest.config.mts); this one turns it on.
 */
const exams = "/api/v1/exams";
const tests = "/api/v1/classroom/tests";
const PASSED = "That day has passed: choose today or a later day";

const today = schoolDayOnOrBefore(todayInIndia());
const ago = (n: number) => {
  const d = new Date(`${todayInIndia()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return schoolDayOnOrBefore(d.toISOString().slice(0, 10));
};
const ahead = (n: number) => schoolDayAfter(todayInIndia(), n);

const rule = (on: boolean) => {
  process.env.PAST_EXAM_DAYS = on ? "refuse" : "allow";
};
const details = (res: request.Response) => res.body.details as { path: string; message: string }[];

beforeEach(async () => {
  await seedSuperAdmin();
  rule(true);
});
afterEach(() => rule(false));

async function setUp() {
  const s = await classroomSchool();
  const exam = (over: object = {}) => request(app).post(exams).set(auth(s.token)).send({ name: "Unit Test 1", type: "unit_test", startDate: ahead(1), endDate: ahead(10), ...over });
  const change = (id: string, body: object) => request(app).patch(`${exams}/${id}`).set(auth(s.token)).send(body);
  const paper = (subjectId: string, date: string) => ({ subjectId, date, startTime: "09:00", durationMinutes: 60 });
  const add = (examId: string, papers: object[]) => request(app).post(`${exams}/${examId}/papers`).set(auth(s.token)).send({ classIds: [s.class5.id], papers });
  const move = (examId: string, paperId: string, body: object) => request(app).patch(`${exams}/${examId}/papers/${paperId}`).set(auth(s.token)).send(body);
  return { s, exam, change, paper, add, move };
}

describe("an exam on a day that has passed", () => {
  it("is not scheduled; from today it is", async () => {
    const { exam } = await setUp();
    const past = await exam({ startDate: ago(3) });
    expect(past.status).toBe(400);
    expect(details(past)).toEqual([{ path: "startDate", message: PASSED }]);
    expect((await exam({ startDate: today === todayInIndia() ? today : ahead(1) })).status).toBe(201);
  });

  it("is not moved there, while a running exam keeps its old first day and can be renamed and made longer", async () => {
    const { exam, change } = await setUp();
    const coming = (await exam()).body.data.id;
    expect(details(await change(coming, { startDate: ago(3) }))).toEqual([{ path: "startDate", message: PASSED }]);

    rule(false);
    const running = (await exam({ name: "Half-Yearly Exam", startDate: ago(20), endDate: ago(18) })).body.data.id;
    rule(true);
    const renamed = await change(running, { name: "Mid Term", startDate: ago(20), endDate: ago(18) });
    expect(renamed.status, JSON.stringify(renamed.body)).toBe(200);
    // A later day that has passed too: it is the school day after the old last day, so it is never the same day (on a Saturday and a Sunday ago(18) and ago(17) are one day).
    expect(details(await change(running, { endDate: schoolDayAfter(ago(18), 1) }))).toEqual([{ path: "endDate", message: PASSED }]);
  });
});

describe("a paper on a day that has passed", () => {
  it("is not added or moved there; one already there is over: nothing of it changes (2026-12-31)", async () => {
    const { s, exam, paper, add, move } = await setUp();
    rule(false);
    const id = (await exam({ startDate: ago(20), endDate: ahead(10) })).body.data.id;
    const old = (await add(id, [paper(s.maths, ago(14))])).body.data.items[0].id;
    rule(true);

    const past = await add(id, [paper(s.english, ago(7))]);
    expect(past.status).toBe(400);
    expect(details(past)).toEqual([{ path: "papers.0.date", message: PASSED }]);
    for (const body of [{ date: ago(7) }, { date: ahead(3) }, { topic: "Algebra" }, { date: ago(14), maxMarks: 50 }]) {
      const res = await move(id, old, body);
      expect([res.status, res.body.code], JSON.stringify(res.body)).toEqual([409, "PAPER_OVER"]);
    }
    expect((await add(id, [paper(s.english, ahead(2))])).status).toBe(201);
  });
});

describe("a class test on a day that has passed", () => {
  it("is not set or moved there; one already held is closed (2026-12-18: its day, topic and size change no more)", async () => {
    const { s } = await setUp();
    const set = (date: string) => request(app).post(tests).set(auth(s.tokens.dev)).send({ ...s.a, subjectId: s.english, date, topic: "Poems", maxMarks: 20 });
    const change = (id: string, body: object) => request(app).patch(`${tests}/${id}`).set(auth(s.tokens.dev)).send(body);

    const past = await set(ago(3));
    expect(past.status).toBe(400);
    expect(details(past)).toEqual([{ path: "date", message: PASSED }]);
    const coming = (await set(ahead(2))).body.data.id;
    expect(details(await change(coming, { date: ago(3) }))).toEqual([{ path: "date", message: PASSED }]);

    rule(false);
    const held = (await set(ago(7))).body.data.id;
    rule(true);
    const res = await change(held, { date: ago(7), topic: "Prose" });
    expect([res.status, res.body.code], JSON.stringify(res.body)).toEqual([409, "TEST_LOCKED"]);
  });
});
