import { beforeEach, vi } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { itKeepsSchoolsApart } from "../../../test/tenantIsolation";
import { parentOf } from "../../../test/parents";
import { addClass, addSubject, auth, saveAllotments } from "../../../test/timetable";
import { Tenant } from "../../tenants/models/Tenant";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { ClassTest } from "../models/ClassWork";
import { StudentFeedback } from "../models/StudentFeedback";
import { Types } from "mongoose";
import { clock, instantAt } from "../../../utils/clock";

const api = "/api/v1/classroom";

beforeEach(async () => {
  await seedSuperAdmin();
});

itKeepsSchoolsApart("classroom", {
  seed: async (a) => {
    const event = (await request(app).post(`${api}/calendar`).set(auth(a.token)).send({ title: "Diwali", kind: "holiday", startDate: "2026-11-08", endDate: "2026-11-10" })).body.data;
    // A child with a parent who has a login, and a leave sent by that parent.
    await Tenant.updateOne({ _id: a.tenantId }, { $set: { "settings.sectionDetailsRequired": false } });
    await request(app).post("/api/v1/academics/academic-years/initial").set(auth(a.token)).send({ name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31" });
    const klass = await addClass(a.token, "Class 5", ["A"]);
    const child = (
      await request(app)
        .post("/api/v1/students")
        .set(auth(a.token))
        .send({
          firstName: "Asha",
          lastName: "Verma",
          gender: "Female",
          dateOfBirth: "2018-05-14",
          address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
          previousSchool: { name: "Little Flower School" },
          classId: klass.id,
          sectionId: klass.sections[0].id,
          guardians: [{ name: "Ravi Verma", relation: "Father", isPrimary: true, mobile: "9876543210" }],
        })
    ).body.data;
    const parent = (await parentOf(child.guardians[0].id)).token;
    const leave = (await request(app).post(`/api/v1/parent/children/${child.id}/leaves`).set(auth(parent)).send({ fromDate: "2026-11-12", reason: "Fever" })).body.data;
    // A subject of the section and a test of it.
    const unit = { classId: klass.id, sectionId: klass.sections[0].id };
    const subjectId = await addSubject(a.token, "Mathematics");
    await saveAllotments(a.token, unit, [{ subjectId, periodsPerWeek: 5 }]);
    // A test is a teacher's to set (the school only reads it), so the record is made directly.
    const made = await ClassTest.create({ tenantId: a.tenantId, academicYearId: await AcademicYearService.activeYearId(a.tenantId), classId: klass.id, sectionId: klass.sections[0].id, subjectId, date: new Date("2026-11-02T00:00:00.000Z"), topic: "Fractions", maxMarks: 20, createdBy: { name: "A teacher", role: "teacher" } });
    const test = { id: made._id.toString() };
    // The subject's chapters, and a day of its diary.
    await request(app).put(`${api}/syllabus`).set(auth(a.token)).send({ ...unit, subjectId, chapters: [{ name: "Numbers" }] });
    // The subject's target.
    await request(app).put(`${api}/targets`).set(auth(a.token)).send({ ...unit, subjectId, lines: [{ chapters: 3, by: "2026-11-30", when: "month_end" }] });
    // The day's diary with a photo of its homework, written on its own day (a day gone by is closed once the next school day begins).
    const then = vi.spyOn(clock, "now").mockReturnValue(instantAt("2026-11-02", 15 * 60));
    const day = (
      await request(app)
        .put(`${api}/diary`)
        .set(auth(a.token))
        .field("data", JSON.stringify({ ...unit, subjectId, date: "2026-11-02", taught: "Place value" }))
        .attach("homeworkFiles", Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1]), "page.jpg")
    ).body.data;
    then.mockRestore();
    const photoId = day.subjects[0].entry.files[0].id as string;
    // A teacher's note about the child (a teacher writes it, the school only reads it: the record is made directly).
    await StudentFeedback.create({ tenantId: a.tenantId, academicYearId: await AcademicYearService.activeYearId(a.tenantId), studentId: child.id, classId: klass.id, sectionId: klass.sections[0].id, text: "Needs to sit in front", author: { userId: new Types.ObjectId(), teacherId: new Types.ObjectId(), name: "A teacher" } });
    // And its own choice about the diary reminder.
    await request(app).put(`${api}/reminder`).set(auth(a.token)).send({ enabled: false, time: "13:00" });
    return { studentId: child.id as string, eventId: event.id as string, leaveId: leave.id as string, classId: klass.id, sectionId: klass.sections[0].id, subjectId, testId: test.id as string, photoId };
  },

  snapshot: async (a, ctx) => ({
    calendar: (await request(app).get(`${api}/calendar`).set(auth(a.token))).body.data,
    leaves: (await request(app).get(`${api}/leaves`).set(auth(a.token))).body.data,
    progress: (await request(app).get(`${api}/progress?from=2026-11-01&to=2026-11-30`).set(auth(a.token))).body.data,
    reminder: (await request(app).get(`${api}/reminder`).set(auth(a.token))).body.data,
    feedback: (await request(app).get(`${api}/feedback?studentId=${ctx.studentId}`).set(auth(a.token))).body.data,
  }),

  lists: [
    { name: "the calendar", path: `${api}/calendar`, showsRecords: (body) => body.data.items.length > 0 },
    { name: "the leaves", path: `${api}/leaves`, showsRecords: (body) => body.data.items.length > 0 },
    { name: "the teaching progress", path: `${api}/progress?from=2026-11-01&to=2026-11-30`, showsRecords: (body) => body.data.rows.length > 0 },
    { name: "the day by day teaching list", path: `${api}/progress/log?from=2026-11-01&to=2026-11-30`, showsRecords: (body) => body.data.items.length > 0 },
    { name: "the feedback inbox", path: `${api}/feedback/all`, showsRecords: (body) => body.data.items.length > 0 },
    { name: "the targets", path: `${api}/targets`, showsRecords: (body) => body.data.rows.some((r: { lines: unknown[] }) => r.lines.length > 0) },
  ],

  probes: [
    { name: "changing its holiday", method: "patch", path: (c) => `${api}/calendar/${c.eventId}`, body: () => ({ title: "Hacked" }) },
    { name: "taking its holiday off", method: "delete", path: (c) => `${api}/calendar/${c.eventId}` },
    { name: "answering its leave", method: "post", path: (c) => `${api}/leaves/${c.leaveId}/decide`, body: () => ({ status: "approved" }) },
    { name: "reading its class's attendance", method: "get", path: (c) => `${api}/attendance?classId=${c.classId}&sectionId=${c.sectionId}&date=2026-11-02` },
    { name: "reading whom its class's attendance is with", method: "get", path: (c) => `${api}/attendance/access?classId=${c.classId}&sectionId=${c.sectionId}&date=2026-11-02` },
    { name: "handing its class's attendance over", method: "put", path: () => `${api}/attendance/access`, body: (c) => ({ classId: c.classId, sectionId: c.sectionId, date: "2027-03-01", teacherId: null }) },
    { name: "taking its class's attendance", method: "put", path: () => `${api}/attendance`, body: (c) => ({ classId: c.classId, sectionId: c.sectionId, date: "2026-11-02", marks: [] }) },
    { name: "reading its class's diary", method: "get", path: (c) => `${api}/diary?classId=${c.classId}&sectionId=${c.sectionId}&date=2026-11-02` },
    { name: "writing its class's diary", method: "put", path: () => `${api}/diary`, body: (c) => ({ classId: c.classId, sectionId: c.sectionId, date: "2026-11-02", subjectId: c.subjectId, taught: "Hacked" }) },
    { name: "opening its diary photo", method: "get", path: (c) => `${api}/diary/files/${c.photoId}` },
    { name: "writing its subject's chapters", method: "put", path: () => `${api}/syllabus`, body: (c) => ({ classId: c.classId, sectionId: c.sectionId, subjectId: c.subjectId, chapters: [{ name: "Hacked" }] }) },
    { name: "reading its class's teaching progress", method: "get", path: (c) => `${api}/progress?from=2026-11-01&to=2026-11-30&classId=${c.classId}` },
    { name: "reading its class's teaching list", method: "get", path: (c) => `${api}/progress/log?from=2026-11-01&to=2026-11-30&classId=${c.classId}` },
    { name: "setting its subject's targets", method: "put", path: () => `${api}/targets`, body: (c) => ({ classId: c.classId, sectionId: c.sectionId, subjectId: c.subjectId, lines: [] }) },
    { name: "reading its class's targets", method: "get", path: (c) => `${api}/targets?classId=${c.classId}` },
    { name: "copying its subject's chapters", method: "get", path: (c) => `${api}/syllabus/sources?classId=${c.classId}&sectionId=${c.sectionId}&subjectId=${c.subjectId}` },
    { name: "reading its class's teaching file", method: "get", path: (c) => `${api}/progress/export?from=2026-11-01&to=2026-11-30&classId=${c.classId}` },
    { name: "reading its class's tests", method: "get", path: (c) => `${api}/tests?classId=${c.classId}&sectionId=${c.sectionId}` },
    { name: "reading its test", method: "get", path: (c) => `${api}/tests/${c.testId}` },
    { name: "entering its test's marks", method: "put", path: (c) => `${api}/tests/${c.testId}/marks`, body: () => ({ marks: [] }) },
    { name: "taking its test away", method: "delete", path: (c) => `${api}/tests/${c.testId}` },
    { name: "reading the feedback about its child", method: "get", path: (c) => `${api}/feedback?studentId=${c.studentId}` },
  ],
});
