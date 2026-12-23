import { beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { admit } from "../../../test/classroom";
import { itKeepsSchoolsApart } from "../../../test/tenantIsolation";
import { addClass, addSubject, addTeacher, auth } from "../../../test/timetable";

const api = "/api/v1/exams";

beforeEach(async () => {
  await seedSuperAdmin();
});

itKeepsSchoolsApart("exams", {
  seed: async (a) => {
    await request(app).post("/api/v1/academics/academic-years/initial").set(auth(a.token)).send({ name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31" });
    const klass = await addClass(a.token, "Class 5");
    const subjectId = await addSubject(a.token, "Mathematics");
    const exam = (await request(app).post(api).set(auth(a.token)).send({ name: "Half-Yearly Exam", type: "half_yearly", startDate: "2026-09-15", endDate: "2026-09-26" })).body.data;
    const paper = (
      await request(app)
        .post(`${api}/${exam.id}/papers`)
        .set(auth(a.token))
        .send({ classIds: [klass.id], papers: [{ subjectId, date: "2026-09-15", startTime: "09:00", durationMinutes: 180, maxMarks: 50 }] })
    ).body.data.items[0];
    // Where its children sit (2026-11-27).
    await request(app).put(`${api}/grade-scale`).set(auth(a.token)).send({ grades: [{ name: "A", from: 80, to: 100 }] });
    const room = (await request(app).post(`${api}/${exam.id}/rooms`).set(auth(a.token)).send({ room: "Room 101", classId: klass.id, sectionId: null, fromRoll: 1, toRoll: 30 })).body.data;
    // Who watches it (2026-11-27).
    const teacherId = await addTeacher(a.token, "Meena Singh");
    await request(app).put(`${api}/${exam.id}/duties`).set(auth(a.token)).send({ room: "Room 101", teacherIds: [teacherId] });
    // A photo of its syllabus (2026-12-10).
    const chapters = await request(app)
      .put(`${api}/papers/${paper.id}/chapters`)
      .set(auth(a.token))
      .field("data", JSON.stringify({ classId: klass.id, text: "Ch 1 to 4" }))
      .attach("files", Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("a page")]), "page.jpg");
    // A child in the class, whose report card a remark is written on (2026-12-17).
    const mobile = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
    const child = (await admit(a.token, klass.id, null, "Asha", "Verma", { name: "Ravi Verma", relation: "Father", isPrimary: true, mobile })).body.data;
    return { examId: exam.id as string, studentId: child.id as string, paperId: paper.id as string, classId: klass.id as string, subjectId, roomId: room.id as string, teacherId, fileId: chapters.body.data.approvedFiles[0].id as string };
  },

  snapshot: async (a, c) => ({
    list: (await request(app).get(api).set(auth(a.token))).body.data,
    exam: (await request(app).get(`${api}/${c.examId}`).set(auth(a.token))).body.data,
    results: (await request(app).get(`${api}/${c.examId}/results`).set(auth(a.token))).body.data,
    classExams: (await request(app).get(`${api}/class?classId=${c.classId}&sectionId=none`).set(auth(a.token))).body.data,
    // What a person counts each grade as (2026-12-20): one school's never becomes another's.
    scale: (await request(app).get(`${api}/grade-scale`).set(auth(a.token))).body.data,
    sheet: (await request(app).get(`${api}/papers/${c.paperId}/marks?classId=${c.classId}&sectionId=none`).set(auth(a.token))).body.data,
    rooms: (await request(app).get(`${api}/${c.examId}/rooms`).set(auth(a.token))).body.data,
    roster: (await request(app).get(`${api}/${c.examId}/students?classId=${c.classId}`).set(auth(a.token))).body.data,
    // Every child of the exam, and the classes to filter by (2026-12-03).
    everyone: (await request(app).get(`${api}/${c.examId}/students`).set(auth(a.token))).body.data,
    // Whether the class's report cards are published (2026-12-17).
    reportCards: (await request(app).get(`${api}/${c.examId}/class-report-cards?classId=${c.classId}&sectionId=none`).set(auth(a.token))).body,
  }),

  lists: [{ name: "the exams", path: api, showsRecords: (body) => body.data.items.length > 0 }],

  probes: [
    { name: "reading the marksheets of its class", method: "get", path: (c) => `${api}/marksheets?classId=${c.classId}&sectionId=none` },
    { name: "reading its exam", method: "get", path: (c) => `${api}/${c.examId}` },
    { name: "changing its exam", method: "patch", path: (c) => `${api}/${c.examId}`, body: () => ({ name: "Hacked" }) },
    { name: "making its exam inactive", method: "post", path: (c) => `${api}/${c.examId}/deactivate` },
    { name: "making its exam active", method: "post", path: (c) => `${api}/${c.examId}/reactivate` },
    {
      name: "adding a paper to its exam",
      method: "post",
      path: (c) => `${api}/${c.examId}/papers`,
      body: (c) => ({ classIds: [c.classId], papers: [{ subjectId: c.subjectId, date: "2026-09-16", startTime: "09:00", durationMinutes: 60 }] }),
    },
    { name: "changing its paper", method: "patch", path: (c) => `${api}/${c.examId}/papers/${c.paperId}`, body: () => ({ topic: "Hacked" }) },
    { name: "writing the chapters of its paper", method: "put", path: (c) => `${api}/papers/${c.paperId}/chapters`, body: (c) => ({ classId: c.classId, text: "Hacked" }) },
    { name: "opening a photo of its syllabus", method: "get", path: (c) => `${api}/chapter-files/${c.fileId}` },
    { name: "taking its paper off", method: "post", path: (c) => `${api}/${c.examId}/papers/${c.paperId}/deactivate` },
    { name: "bringing its paper back", method: "post", path: (c) => `${api}/${c.examId}/papers/${c.paperId}/reactivate` },
    // The teachers' side: a class's exams, and the marks (2026-11-06).
    { name: "reading the exams of its class", method: "get", path: (c) => `${api}/class?classId=${c.classId}&sectionId=none` },
    { name: "reading the marks sheet of its paper", method: "get", path: (c) => `${api}/papers/${c.paperId}/marks?classId=${c.classId}&sectionId=none` },
    {
      name: "entering marks in its paper",
      method: "put",
      path: (c) => `${api}/papers/${c.paperId}/marks`,
      body: (c) => ({ classId: c.classId, sectionId: null, marks: [] }),
    },
    // The children of an exam, their roll numbers and rooms (2026-11-27).
    { name: "reading the children of its exam", method: "get", path: (c) => `${api}/${c.examId}/students?classId=${c.classId}` },
    { name: "reading all the children of its exam", method: "get", path: (c) => `${api}/${c.examId}/students` },
    { name: "giving roll numbers in its exam", method: "put", path: (c) => `${api}/${c.examId}/roll-numbers`, body: () => ({ rows: [{ studentId: "6af2b7c87fdf3025aeb6d521", rollNumber: 1 }] }) },
    { name: "reading the rooms of its exam", method: "get", path: (c) => `${api}/${c.examId}/rooms` },
    // Result (2026-12-04).
    { name: "reading the result of its exam", method: "get", path: (c) => `${api}/${c.examId}/results` },
    { name: "reading the result of its class", method: "get", path: (c) => `${api}/${c.examId}/results/class?classId=${c.classId}&sectionId=none` },
    { name: "searching the students of its result", method: "get", path: (c) => `${api}/${c.examId}/results/students?q=as` },
    { name: "adding a room to its exam", method: "post", path: (c) => `${api}/${c.examId}/rooms`, body: (c) => ({ room: "Hacked", classId: c.classId, sectionId: null, fromRoll: 31, toRoll: 40 }) },
    { name: "changing its room", method: "patch", path: (c) => `${api}/${c.examId}/rooms/${c.roomId}`, body: (c) => ({ room: "Hacked", classId: c.classId, sectionId: null, fromRoll: 1, toRoll: 30 }) },
    { name: "taking its room away", method: "delete", path: (c) => `${api}/${c.examId}/rooms/${c.roomId}` },
    // Exam duty (2026-11-27).
    { name: "reading the teachers for its exam", method: "get", path: (c) => `${api}/${c.examId}/teachers` },
    { name: "naming the duty of its room", method: "put", path: (c) => `${api}/${c.examId}/duties`, body: (c) => ({ room: "Room 101", teacherIds: [c.teacherId] }) },
    // Publishing the report cards (2026-12-17).
    { name: "previewing the report cards of its class", method: "get", path: (c) => `${api}/${c.examId}/class-report-cards?classId=${c.classId}&sectionId=none` },
    { name: "publishing the report cards of its class", method: "post", path: (c) => `${api}/${c.examId}/publish`, body: (c) => ({ classId: c.classId, sectionId: null }) },
    { name: "taking back the report cards of its class", method: "post", path: (c) => `${api}/${c.examId}/unpublish`, body: (c) => ({ classId: c.classId, sectionId: null }) },
    // Sending a child's result to the parents (2026-12-22).
    { name: "reading who of its class is sent to the parents", method: "get", path: (c) => `${api}/${c.examId}/release?classId=${c.classId}&sectionId=none` },
    { name: "sending a child of its class to the parents", method: "post", path: (c) => `${api}/${c.examId}/release`, body: (c) => ({ classId: c.classId, sectionId: null, studentIds: [c.studentId], allowDues: true }) },
    { name: "taking a child of its class back from the parents", method: "post", path: (c) => `${api}/${c.examId}/release/withdraw`, body: (c) => ({ classId: c.classId, sectionId: null, studentIds: [c.studentId] }) },
    { name: "writing a remark on a report card of its class", method: "put", path: (c) => `${api}/${c.examId}/remarks`, body: (c) => ({ classId: c.classId, sectionId: null, studentId: c.studentId, remark: "Hacked" }) },
  ],
});
