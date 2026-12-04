import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";

/**
 * How long before a paper the children come (2026-12-03, user: "exam 9 se 12 hai aur kitne der pehle aana hai school, ye bhi do jisse sabko pata
 * chal jaye"). The exam keeps the minutes; everyone who reads a paper's time reads the time to come by with it.
 */

const api = "/api/v1/exams";
const details = (res: request.Response) => res.body.details as { path: string; message: string }[];
const EXAM = { name: "Half-Yearly Exam", type: "half_yearly", startDate: "2027-02-15", endDate: "2027-02-26" };
const WORDS = "Come before the exam is 5 minutes to 3 hours";

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("how long before a paper to come", () => {
  it("is kept with the exam: given, kept by a change that does not mention it, and cleared", async () => {
    const s = await classroomSchool();
    const made = await request(app).post(api).set(auth(s.token)).send({ ...EXAM, reportBefore: 30 });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    expect(made.body.data.reportBefore).toBe(30);
    const id = made.body.data.id;
    const change = (body: object) => request(app).patch(`${api}/${id}`).set(auth(s.token)).send(body);
    expect((await change({ note: "Bring a pencil" })).body.data.reportBefore).toBe(30);
    expect((await request(app).get(api).set(auth(s.token))).body.data.items[0].reportBefore).toBe(30);
    expect((await change({ reportBefore: null })).body.data.reportBefore).toBeNull();

    // An exam that was never given one says so.
    const plain = await request(app).post(api).set(auth(s.token)).send({ ...EXAM, name: "Annual Exam", type: "annual", startDate: "2027-03-01", endDate: "2027-03-05" });
    expect(plain.body.data.reportBefore).toBeNull();
  });

  it("is 5 minutes to 3 hours, in whole minutes", async () => {
    const s = await classroomSchool();
    for (const reportBefore of [0, 4, 181, 12.5]) {
      const res = await request(app).post(api).set(auth(s.token)).send({ ...EXAM, reportBefore });
      expect(res.status, String(reportBefore)).toBe(400);
      expect(details(res)).toContainEqual({ path: "reportBefore", message: WORDS });
    }
  });

  it("is said as the time to come by wherever a paper's time is read: the school, the class's teacher, the parent and the teacher on duty", async () => {
    const s = await classroomSchool();
    const exam = (await request(app).post(api).set(auth(s.token)).send({ ...EXAM, reportBefore: 45 })).body.data;
    const paper = (subjectId: string, startTime: string) => ({ subjectId, date: "2027-02-15", startTime, durationMinutes: 60 });
    const added = await request(app).post(`${api}/${exam.id}/papers`).set(auth(s.token)).send({ classIds: [s.class5.id], papers: [paper(s.maths, "09:00"), paper(s.english, "11:00")] });
    expect(added.status, JSON.stringify(added.body)).toBe(201);

    // The school's reading of the exam: each paper's own.
    const detail = (await request(app).get(`${api}/${exam.id}`).set(auth(s.token))).body.data;
    expect(detail.papers.map((p: { startTime: string; reportTime: string }) => [p.startTime, p.reportTime])).toEqual([["09:00", "08:15"], ["11:00", "10:15"]]);

    // A class's reading: the papers, and the day of the week by its first paper.
    const klass = (await request(app).get(`${api}/class?classId=${s.a.classId}&sectionId=${s.a.sectionId}&date=2027-02-15`).set(auth(s.tokens.dev))).body.data;
    expect(klass.items[0].papers.map((p: { reportTime: string }) => p.reportTime)).toEqual(["08:15", "10:15"]);
    expect(klass.week.days[0].reportTime).toBe("08:15");

    // The parent.
    const asha = (await request(app).get(`/api/v1/parent/children/${s.asha.id}/exams`).set(auth(s.tokens.ravi))).body.data.items[0];
    expect(asha.papers.map((p: { reportTime: string }) => p.reportTime)).toEqual(["08:15", "10:15"]);

    // The teacher on duty: the day's.
    await request(app).put(`${api}/${exam.id}/roll-numbers`).set(auth(s.token)).send({ rows: [{ studentId: s.asha.id, rollNumber: 1 }] });
    await request(app).post(`${api}/${exam.id}/rooms`).set(auth(s.token)).send({ room: "Room 101", ...s.a, fromRoll: 1, toRoll: 30 });
    await request(app).put(`${api}/${exam.id}/duties`).set(auth(s.token)).send({ room: "Room 101", teacherIds: [s.kiran] });
    const mine = (await request(app).get(`${api}/my-duties`).set(auth(s.tokens.kiran))).body.data.items[0];
    expect(mine.days[0]).toMatchObject({ date: "2027-02-15", startTime: "09:00", endTime: "12:00", reportTime: "08:15" });
  });

  it("says no time to come by when the exam gave none, and never before midnight", async () => {
    const s = await classroomSchool();
    const none = (await request(app).post(api).set(auth(s.token)).send(EXAM)).body.data;
    await request(app).post(`${api}/${none.id}/papers`).set(auth(s.token)).send({ classIds: [s.class5.id], papers: [{ subjectId: s.maths, date: "2027-02-15", startTime: "09:00", durationMinutes: 60 }] });
    expect((await request(app).get(`${api}/${none.id}`).set(auth(s.token))).body.data.papers[0].reportTime).toBeNull();

    const early = (await request(app).post(api).set(auth(s.token)).send({ ...EXAM, name: "Annual Exam", type: "annual", reportBefore: 60, startDate: "2027-03-01", endDate: "2027-03-05" })).body.data;
    await request(app).post(`${api}/${early.id}/papers`).set(auth(s.token)).send({ classIds: [s.class1.id], papers: [{ subjectId: s.maths, date: "2027-03-02", startTime: "00:30", durationMinutes: 60 }] });
    expect((await request(app).get(`${api}/${early.id}`).set(auth(s.token))).body.data.papers[0].reportTime).toBe("00:00");
  });
});
