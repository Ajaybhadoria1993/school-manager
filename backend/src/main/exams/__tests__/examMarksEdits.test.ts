import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";
import { graceOver } from "../../../test/grace";

/**
 * When marks can be changed (2026-12-08, the owner: "teacher kisi bacche k number d to 1 baar daal paye, dusri baar m admin ki permission"): a
 * child's marks are changed for 15 minutes by who entered them (2026-12-29); then changing them takes the school admin, or a request for that child the admin accepted, which allows one
 * change. The server keeps the rule so the website and the phone agree. The sheet says when the marks were entered and last saved, by whom.
 */

const api = "/api/v1/exams";
const PAST = "2026-09-15";
const EXAM = { name: "Half-Yearly Exam", type: "half_yearly", startDate: "2026-04-10", endDate: "2027-03-20" };

type Sheet = {
  students: { id: string; name: string; marks: number | null; absent: boolean; locked: boolean }[];
  entry: { enteredAt: string; editedAt: string; enteredBy: string; editedBy: string } | null;
  limited: boolean;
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
  const save = (token: string, asha: number | null, maxMarks?: number, kabir?: number) =>
    request(app)
      .put(`${api}/papers/${paper.id}/marks`)
      .set(auth(token))
      .send({
        classId: s.a.classId,
        sectionId: s.a.sectionId,
        marks: [{ studentId: s.asha.id, marks: asha, absent: false }, ...(kabir === undefined ? [] : [{ studentId: s.kabir.id, marks: kabir, absent: false }])],
        ...(maxMarks ? { maxMarks } : {}),
      });
  const ask = (token: string, studentId: string = s.asha.id) =>
    request(app).post("/api/v1/requests").set(auth(token)).send({ kind: "marks", targetId: paper.id, part: studentId, reason: "Wrongly entered 40 for 44" });
  const decide = (id: string, approve = true) => request(app).post(`/api/v1/requests/${id}/decide`).set(auth(s.token)).send({ approve });
  const asha = async (token: string) => (await sheet(token)).students.find((c) => c.name === "Asha Verma")!;
  return { s, paper, sheet, save, ask, decide, asha };
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a child's marks: changed for 15 minutes, then only with the school admin's leave", () => {
  it("is open before anything is entered and for 15 minutes after, then locked for the teacher; each change is on the record", async () => {
    const { s, sheet, save, asha } = await setUp();
    expect(await sheet(s.tokens.meena)).toMatchObject({ entry: null, limited: true });
    expect((await asha(s.tokens.meena)).locked).toBe(false);
    for (const marks of [38, 39, 40]) expect((await save(s.tokens.meena, marks)).status).toBe(200);
    expect(await asha(s.tokens.meena)).toMatchObject({ marks: 40, locked: false, changeableUntil: expect.any(String) });
    await graceOver();
    expect(await asha(s.tokens.meena)).toMatchObject({
      marks: 40,
      locked: true,
      history: [{ from: null, to: "38 / 50", by: "Meena Singh", at: expect.any(String) }, { from: "38 / 50", to: "39 / 50" }, { from: "39 / 50", to: "40 / 50" }],
    });
    const again = await save(s.tokens.meena, 42);
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("CHANGE_NEEDS_REQUEST");
    expect(again.body.message).toContain("Asha Verma");
    expect((await asha(s.tokens.meena)).marks).toBe(40);
  });

  it("a child with no marks yet is entered freely beside a locked one; clearing a child's marks is a change too", async () => {
    const { s, save, sheet } = await setUp();
    await save(s.tokens.meena, 40);
    await graceOver();
    // Asha's 40 sent again unchanged, Kabir new: fine.
    expect((await save(s.tokens.meena, 40, undefined, 35)).status).toBe(200);
    expect((await sheet(s.tokens.meena)).students.find((c) => c.name === "Kabir Rao")).toMatchObject({ marks: 35, locked: false });
    expect((await save(s.tokens.meena, null)).body.code).toBe("CHANGE_NEEDS_REQUEST");
  });

  it("a request the admin accepts allows one change of that child, then the marks are locked again", async () => {
    const { s, save, ask, decide, asha } = await setUp();
    await save(s.tokens.meena, 40);
    await graceOver();
    const asked = await ask(s.tokens.meena);
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    expect(asked.body.data).toMatchObject({ kind: "marks", status: "pending", requestedBy: { name: "Meena Singh", role: "teacher" } });
    expect(asked.body.data.title).toBe("Marks of Asha Verma in Half-Yearly Exam, Mathematics");
    expect(asked.body.data.detail).toContain("Entered: 40 / 50");
    // Asking again while it waits is refused.
    expect((await ask(s.tokens.meena)).body.code).toBe("REQUEST_ALREADY_OPEN");
    // Still locked until the admin answers.
    expect((await save(s.tokens.meena, 44)).body.code).toBe("CHANGE_NEEDS_REQUEST");
    expect((await decide(asked.body.data.id)).body.data.status).toBe("approved");
    expect((await save(s.tokens.meena, 44)).status).toBe(200);
    expect((await asha(s.tokens.meena)).marks).toBe(44);
    // Used up: the next change needs a new request.
    expect((await save(s.tokens.meena, 45)).body.code).toBe("CHANGE_NEEDS_REQUEST");
    const mine = (await request(app).get("/api/v1/requests/mine").set(auth(s.tokens.meena))).body.data.items;
    expect(mine[0]).toMatchObject({ status: "used", usedAt: expect.any(String) });
  });

  it("a declined request changes nothing; a request for one child does not open another's marks", async () => {
    const { s, save, ask, decide } = await setUp();
    await save(s.tokens.meena, 40, undefined, 30);
    await graceOver();
    const asked = (await ask(s.tokens.meena, s.kabir.id)).body.data;
    expect((await decide(asked.id)).status).toBe(200);
    expect((await save(s.tokens.meena, 41)).body.code).toBe("CHANGE_NEEDS_REQUEST");
    const second = (await ask(s.tokens.meena)).body.data;
    expect((await decide(second.id, false)).body.data.status).toBe("declined");
    expect((await save(s.tokens.meena, 41)).body.code).toBe("CHANGE_NEEDS_REQUEST");
  });

  it("what the sheet is out of is not changed by a teacher once the 15 minutes are over", async () => {
    const { s, save } = await setUp();
    await save(s.tokens.meena, 40);
    expect((await save(s.tokens.meena, 40, 80)).status).toBe(200);
    await graceOver();
    const res = await save(s.tokens.meena, 40, 60);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("MARKS_LOCKED");
    expect((await save(s.token, 40, 60)).status).toBe(200);
  });

  it("a save that changes nothing writes nothing", async () => {
    const { s, sheet, save } = await setUp();
    await save(s.tokens.meena, 40);
    const entered = (await sheet(s.token)).entry!;
    expect((await save(s.tokens.meena, 40)).status).toBe(200);
    expect((await sheet(s.token)).entry!.editedAt).toBe(entered.editedAt);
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
    await save(s.token, 41);
    const second = (await sheet(s.token)).entry!;
    expect(second.enteredAt).toBe(first.enteredAt);
    expect(second.editedBy).not.toBe("Meena Singh");
    expect(new Date(second.editedAt).getTime()).toBeGreaterThan(new Date(second.enteredAt).getTime());
  });

  it("is never locked for the school admin, who needs no request", async () => {
    const { s, sheet, save, ask, asha } = await setUp();
    for (const marks of [30, 31, 32]) expect((await save(s.token, marks)).status).toBe(200);
    expect(await sheet(s.token)).toMatchObject({ limited: false });
    expect((await asha(s.token)).locked).toBe(false);
    expect((await ask(s.token)).body.code).toBe("NO_REQUEST_NEEDED");
    // The teacher finds it entered, and locked.
    expect((await asha(s.tokens.meena)).locked).toBe(true);
  });
});
