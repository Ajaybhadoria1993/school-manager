import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { addColleague } from "../../../test/schools";
import { auth } from "../../../test/timetable";

/**
 * A screen offers the marks box only to someone who can save it (code review, 2026-12-17): `canWrite` follows the permission the marks route asks for
 * (exams.marks for a teacher, exams.manage for the staff), as well as the class and the subject. The Exam timetable of a staff member who only makes
 * timetables lists the papers, with no box to fill.
 */

const api = "/api/v1/exams";
const EXAM = { name: "Half-Yearly Exam", type: "half_yearly", startDate: "2027-02-15", endDate: "2027-02-26" };

beforeEach(async () => {
  await seedSuperAdmin();
});

async function setUp() {
  const s = await classroomSchool();
  const exam = (await request(app).post(api).set(auth(s.token)).send(EXAM)).body.data as { id: string };
  const add = async (subjectId: string, date: string) => {
    const res = await request(app).post(`${api}/${exam.id}/papers`).set(auth(s.token)).send({ classIds: [s.class5.id], papers: [{ subjectId, date, startTime: "09:00", durationMinutes: 60, maxMarks: 50 }] });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body.data.items[0].id as string;
  };
  const maths = await add(s.maths, "2027-02-15");
  const english = await add(s.english, "2027-02-16");
  const tell = (kind: string, permissions: string[]) => request(app).put(`/api/v1/permissions/${kind}`).set(auth(s.token)).send({ permissions });
  /** Which papers of Class 5 - A the caller is told they may write, by subject. */
  const canWrite = async (token: string) => {
    const res = await request(app).get(`${api}/class?classId=${s.a.classId}&sectionId=${s.a.sectionId}`).set(auth(token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const papers = res.body.data.items[0].papers as { subject: { name: string }; canWrite: boolean }[];
    return Object.fromEntries(papers.map((p) => [p.subject.name, p.canWrite]));
  };
  const sheetCanWrite = async (token: string, paperId: string) => (await request(app).get(`${api}/papers/${paperId}/marks?classId=${s.a.classId}&sectionId=${s.a.sectionId}`).set(auth(token))).body.data.canWrite as boolean;
  return { s, maths, english, tell, canWrite, sheetCanWrite };
}

describe("canWrite on a class's exams and on a marks sheet", () => {
  it("a staff member who only makes timetables reads the papers and is told they cannot write marks; with exams.manage they can", async () => {
    const { s, tell, canWrite } = await setUp();
    const staff = await addColleague(s.tenantId, "management");
    await tell("management", ["timetable.edit"]);
    expect(await canWrite(staff)).toEqual({ Mathematics: false, English: false });
    await tell("management", ["exams.manage"]);
    expect(await canWrite(staff)).toEqual({ Mathematics: true, English: true });
  });

  it("a teacher is told they may write only their own subject, and only while the school lets them enter marks", async () => {
    const { s, maths, tell, canWrite, sheetCanWrite } = await setUp();
    expect(await canWrite(s.tokens.meena)).toEqual({ Mathematics: true, English: false });
    expect(await sheetCanWrite(s.tokens.meena, maths)).toBe(true);
    // The school takes "Enter exam marks" away: they still see their classes' exams, with no box to fill.
    await tell("teacher", ["exams.view"]);
    expect(await canWrite(s.tokens.meena)).toEqual({ Mathematics: false, English: false });
    expect(await sheetCanWrite(s.tokens.meena, maths)).toBe(false);
    // The school admin is not held to it.
    expect(await canWrite(s.token)).toEqual({ Mathematics: true, English: true });
    expect(await sheetCanWrite(s.token, maths)).toBe(true);
  });
});
