import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool, LOGIN_PASSWORD, signInAs } from "../../../test/classroom";
import { emailOf, postStaff } from "../../../test/logins";
import { addColleague } from "../../../test/schools";
import { addSubject, auth, saveAllotments } from "../../../test/timetable";

/**
 * The owner's picture (2026-12-22): the school admin decides, in Permissions, who makes the exam timetable (a receptionist, a staff member, a
 * teacher: for any class); when the paper is held the subject's teacher enters its marks, only for the children who take the subject; the
 * class teacher and whoever the school allowed see the class's marksheet (on the school's own template, or the one it begins with). Each line here is one sentence of that picture.
 */

const api = "/api/v1/exams";
const EXAM = { name: "TERM - I", type: "half_yearly", startDate: "2026-09-01", endDate: "2027-03-31" };
const HELD = "2026-09-15";
const COMING = "2027-03-18";

beforeEach(async () => {
  await seedSuperAdmin();
});

async function setUp() {
  const s = await classroomSchool();
  const tell = (kind: string, permissions: string[]) => request(app).put(`/api/v1/permissions/${kind}`).set(auth(s.token)).send({ permissions });
  const makeExam = (token: string) => request(app).post(api).set(auth(token)).send(EXAM);
  const exam = (await makeExam(s.token)).body.data as { id: string };
  const science = await addSubject(s.token, "Science");
  const hindi = await addSubject(s.token, "Hindi");
  // No marksheet template is saved: the school is on the one it begins with.
  const addPaper = (token: string, classIds: string[], subjectId: string, date = HELD, hour = 9) =>
    request(app).post(`${api}/${exam.id}/papers`).set(auth(token)).send({ classIds, papers: [{ subjectId, date, startTime: `${String(hour).padStart(2, "0")}:00`, durationMinutes: 45, maxMarks: 50 }] });
  const maths = (await addPaper(s.token, [s.class5.id], s.maths, HELD, 9)).body.data.items[0].id as string;
  const english = (await addPaper(s.token, [s.class5.id], s.english, HELD, 11)).body.data.items[0].id as string;
  const sheet = (token: string, paperId: string) => request(app).get(`${api}/papers/${paperId}/marks`).query(s.a).set(auth(token));
  const fill = (token: string, paperId: string, marks: object[] = [{ studentId: s.asha.id, marks: 40 }]) =>
    request(app).put(`${api}/papers/${paperId}/marks`).set(auth(token)).send({ ...s.a, marks });
  const marksheets = (token: string) => request(app).get(`${api}/marksheets`).query(s.a).set(auth(token));
  const publish = (token: string) => request(app).post(`${api}/${exam.id}/publish`).set(auth(token)).send(s.a);
  return { s, tell, makeExam, exam, science, hindi, addPaper, maths, english, sheet, fill, marksheets, publish };
}

describe("who makes the exam timetable", () => {
  it("nobody but the school until the school ticks it; then that kind of person makes it for any class, and unticking takes it back", async () => {
    const { s, tell, makeExam, addPaper, exam, science, hindi } = await setUp();
    const desk = await addColleague(s.tenantId, "receptionist");
    expect((await makeExam(desk)).status).toBe(403);
    expect((await addPaper(desk, [s.class1.id], s.english)).status).toBe(403);
    expect((await makeExam(s.tokens.meena)).status).toBe(403);
    expect((await makeExam(s.tokens.ravi)).status).toBe(403);

    expect((await tell("receptionist", ["exams.manage"])).status).toBe(200);
    // The receptionist adds the papers of two classes to the school's exam.
    const res = await request(app)
      .post(`${api}/${exam.id}/papers`)
      .set(auth(desk))
      .send({ classIds: [s.class1.id, s.class5.id], papers: [{ subjectId: science, date: "2026-09-16", startTime: "09:00", durationMinutes: 45, maxMarks: 50 }] });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    // One paper for both classes at the same time.
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0].classes ?? res.body.data.items[0].classIds).toHaveLength(2);

    await tell("receptionist", ["calendar.view"]);
    expect((await addPaper(desk, [s.class1.id], hindi, "2026-09-17")).status).toBe(403);
  });

  it("a teacher can be given it too: it is then every teacher's, for every class (the Permissions page says so for a kind)", async () => {
    const { s, tell, addPaper, science } = await setUp();
    expect((await addPaper(s.tokens.kiran, [s.class1.id], science, "2026-09-16")).status).toBe(403);
    expect((await tell("teacher", ["calendar.view", "classwork.view", "classwork.manage", "exams.view", "exams.marks", "timetable.view", "exams.manage"])).status).toBe(200);
    // Kiran teaches nothing, and Class 1 is nobody's of the teachers: still allowed, for any class.
    const res = await addPaper(s.tokens.kiran, [s.class1.id], science, "2026-09-16");
    expect(res.status, JSON.stringify(res.body)).toBe(201);
  });
});

describe("who enters the marks of a paper", () => {
  it("the subject's own teacher does, and only their subject; the class teacher reads the others", async () => {
    const { s, maths, english, sheet, fill } = await setUp();
    // Dev teaches English: his own paper yes, the Mathematics of the same class no.
    expect((await sheet(s.tokens.dev, english)).body.data.canWrite).toBe(true);
    expect((await fill(s.tokens.dev, english)).status).toBe(200);
    const notHis = await fill(s.tokens.dev, maths);
    expect(notHis.status).toBe(403);
    expect(notHis.body.code).toBe("NOT_THEIR_SUBJECT");
    // Meena is the class teacher and teaches Mathematics: her own paper yes; Dev's English she sees and cannot fill.
    expect((await fill(s.tokens.meena, maths)).status).toBe(200);
    const eng = await sheet(s.tokens.meena, english);
    expect(eng.status).toBe(200);
    expect(eng.body.data.canWrite).toBe(false);
    expect((await fill(s.tokens.meena, english)).status).toBe(403);
  });

  it("a teacher with no part in the class sees and fills nothing", async () => {
    const { s, maths, sheet, fill } = await setUp();
    expect((await sheet(s.tokens.kiran, maths)).status).toBe(403);
    expect((await fill(s.tokens.kiran, maths)).status).toBe(403);
  });

  it("a receptionist or a staff member fills any class's marks only with the school's tick, and the school always can", async () => {
    const { s, tell, maths, english, fill } = await setUp();
    const desk = await addColleague(s.tenantId, "receptionist");
    expect((await fill(desk, maths)).status).toBe(403);
    await tell("receptionist", ["exams.manage"]);
    expect((await fill(desk, maths)).status).toBe(200);
    expect((await fill(desk, english)).status).toBe(200);
    expect((await fill(s.token, english)).status).toBe(200);
  });

  it("the school can take 'Enter exam marks' away from the teachers: they still see, and cannot fill", async () => {
    const { s, tell, maths, sheet, fill } = await setUp();
    await tell("teacher", ["calendar.view", "classwork.view", "exams.view", "timetable.view"]);
    expect((await sheet(s.tokens.meena, maths)).body.data.canWrite).toBe(false);
    expect((await fill(s.tokens.meena, maths)).status).toBe(403);
  });

  it("marks wait until the paper is held", async () => {
    const { s, addPaper, fill, science } = await setUp();
    await saveAllotments(s.token, s.a, [
      { subjectId: s.maths, periodsPerWeek: 6, teacherId: s.meena },
      { subjectId: s.english, periodsPerWeek: 5, teacherId: s.dev },
      { subjectId: science, periodsPerWeek: 4, teacherId: s.meena },
    ]);
    const coming = (await addPaper(s.token, [s.class5.id], science, COMING, 9)).body.data.items[0].id as string;
    const res = await fill(s.tokens.meena, coming);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("PAPER_NOT_HELD");
  });
});

describe("marks follow the subjects a child has taken", () => {
  it("the sheet lists only the children who take it, and a mark for another child is refused", async () => {
    const { s, addPaper, sheet, fill } = await setUp();
    const sanskrit = await addSubject(s.token, "Sanskrit");
    const french = await addSubject(s.token, "French");
    await saveAllotments(s.token, s.a, [
      { subjectId: s.maths, periodsPerWeek: 6, teacherId: s.meena },
      { subjectId: s.english, periodsPerWeek: 5, teacherId: s.dev },
      { subjectId: sanskrit, periodsPerWeek: 3, teacherId: s.dev, group: "Third language" },
      { subjectId: french, periodsPerWeek: 3, group: "Third language" },
    ]);
    const said = await request(app)
      .put("/api/v1/subjects/choices")
      .set(auth(s.token))
      .send({ ...s.a, students: [{ studentId: s.asha.id, takes: [sanskrit], notTaking: [french] }, { studentId: s.kabir.id, takes: [french], notTaking: [sanskrit] }] });
    expect(said.status, JSON.stringify(said.body)).toBe(200);
    const paper = (await addPaper(s.token, [s.class5.id], sanskrit, "2026-09-18", 9)).body.data.items[0].id as string;
    // Dev teaches Sanskrit here: he sees Asha only.
    const mine = await sheet(s.tokens.dev, paper);
    expect(mine.body.data.students.map((c: { name: string }) => c.name)).toEqual(["Asha Verma"]);
    expect((await fill(s.tokens.dev, paper, [{ studentId: s.asha.id, marks: 30 }])).status).toBe(200);
    const wrong = await fill(s.tokens.dev, paper, [{ studentId: s.kabir.id, marks: 30 }]);
    expect(wrong.status).toBe(400);
    expect(wrong.body.code).toBe("SUBJECT_NOT_TAKEN");
  });
});

describe("the class's marksheet", () => {
  it("the class teacher reads it and publishes it; a subject teacher of another class's teacher and an outsider do not; staff may only read", async () => {
    const { s, tell, marksheets, publish } = await setUp();
    expect((await marksheets(s.tokens.meena)).status).toBe(200);
    expect((await marksheets(s.token)).status).toBe(200);
    expect((await marksheets(s.tokens.kiran)).status).toBe(403);
    const desk = await addColleague(s.tenantId, "receptionist");
    expect((await marksheets(desk)).status).toBe(403);
    await tell("receptionist", ["exams.manage"]);
    expect((await marksheets(desk)).status).toBe(200);
    // Publishing is the class teacher's or the school's, never the front desk's.
    expect((await publish(desk)).status).toBe(403);
    expect((await publish(s.tokens.kiran)).status).toBe(403);
    expect((await publish(s.tokens.dev)).status).toBe(403);
  });
});

describe("one person, not a whole kind", () => {
  it("a teacher who is also on the staff (Coordinator) gets the exam work for every class from their staff role only; the other teachers stay as they were", async () => {
    const { s, tell, makeExam, addPaper, maths, english, fill, science } = await setUp();
    const made = await postStaff(s.token, { name: "Nisha Kapoor", role: "coordinator", alsoTeacher: true, mobile: "9876500077", login: { username: "sun.nisha", password: LOGIN_PASSWORD } });
    expect(made.status).toBe(201);
    const nisha = await signInAs(emailOf("sun.nisha"));
    expect((await addPaper(nisha, [s.class1.id], science, "2026-09-16")).status).toBe(403);
    expect((await fill(nisha, maths)).status).toBe(403);

    expect((await tell("coordinator", ["exams.manage"])).status).toBe(200);
    // Nisha teaches nothing in 5 - A, yet she makes a paper for Class 1 and enters the marks of both its subjects.
    expect((await addPaper(nisha, [s.class1.id], science, "2026-09-16")).status).toBe(201);
    expect((await fill(nisha, maths)).status).toBe(200);
    expect((await fill(nisha, english)).status).toBe(200);
    // Meena and Kiran are teachers only: nothing changed for them.
    expect((await makeExam(s.tokens.meena)).status).toBe(403);
    expect((await addPaper(s.tokens.kiran, [s.class1.id], s.maths, "2026-09-17")).status).toBe(403);
    expect((await fill(s.tokens.dev, maths)).status).toBe(403);
  });
});

describe("a school that has saved no marksheet template", () => {
  it("draws the class's marksheet with the school's own subjects as its lines, whatever it calls them", async () => {
    const { s, exam, marksheets } = await setUp();
    // "Maths", not the default's "Math": the lines come from the class's papers, so the spelling cannot miss.
    const maths = await addSubject(s.token, "Maths");
    await saveAllotments(s.token, s.a, [
      { subjectId: maths, periodsPerWeek: 6, teacherId: s.meena },
      { subjectId: s.english, periodsPerWeek: 5, teacherId: s.dev },
    ]);
    const paper = await request(app)
      .post(`${api}/${exam.id}/papers`)
      .set(auth(s.token))
      .send({ classIds: [s.class5.id], papers: [{ subjectId: maths, date: HELD, startTime: "13:00", durationMinutes: 45, maxMarks: 50 }] });
    expect(paper.status, JSON.stringify(paper.body)).toBe(201);
    const saved = await request(app).put(`${api}/papers/${paper.body.data.items[0].id}/marks`).set(auth(s.tokens.meena)).send({ ...s.a, marks: [{ studentId: s.asha.id, marks: 40 }] });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);

    const res = await marksheets(s.tokens.meena);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.template).toMatchObject({ id: "default", name: "Term wise" });
    expect(res.body.data.template.subjects.map((x: { name: string }) => x.name).sort()).toEqual(["English", "Mathematics", "Maths"]);
    // The columns are the school's own exams too: this school's exam is "TERM - I", whatever it was called.
    expect(res.body.data.template.columns).toEqual([{ label: "TERM - I", counts: 100, exam: null }]);
    // Nothing is left out: every paper's subject has its own line.
    expect(res.body.data.missing).toEqual([]);
    const asha = res.body.data.students.find((c: { id: string }) => c.id === s.asha.id);
    const lines = asha.sheet.lines as { label: string; cells: string[] }[];
    expect(lines.find((l) => l.label === "Maths")?.cells[0]).toContain("40");
    expect(lines.map((l) => l.label).sort()).toEqual(["English", "Mathematics", "Maths"]);
  });

  it("says to make the exam timetable first when the class has no paper yet: the marksheet is built from it", async () => {
    const { s, marksheets } = await setUp();
    // Class 1 has no paper in any exam: the default has nothing to make columns from.
    const res = await request(app).get(`${api}/marksheets`).query({ classId: s.class1.id, sectionId: "none" }).set(auth(s.token));
    expect(res.status, JSON.stringify(res.body)).toBe(409);
    expect(res.body.code).toBe("NO_EXAM_COLUMN");
    expect(res.body.message).toContain("no exam timetable yet");
    void marksheets;
  });

  it("takes the columns from whatever the school called its exams, in the order they begin", async () => {
    const { s, exam, science, makeExam, addPaper, marksheets } = await setUp();
    // A second exam with a name no default column has, beginning earlier (before TERM - I), and one paper of Science for Class 5.
    const made = await request(app).post(api).set(auth(s.token)).send({ name: "Half Yearly Examination", type: "half_yearly", startDate: "2026-04-10", endDate: "2026-04-30" });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const second = made.body.data as { id: string };
    const paper = await request(app).post(`${api}/${second.id}/papers`).set(auth(s.token)).send({ classIds: [s.class5.id], papers: [{ subjectId: science, date: "2026-04-15", startTime: "09:00", durationMinutes: 45, maxMarks: 80 }] });
    expect(paper.status, JSON.stringify(paper.body)).toBe(201);
    const res = await marksheets(s.tokens.meena);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.template.columns.map((c: { label: string }) => c.label)).toEqual(["Half Yearly Examination", "TERM - I"]);
    // Science has a box in the exam that begins first only, out of what its paper is out of.
    const line = res.body.data.template.subjects.find((x: { name: string }) => x.name === "Science");
    expect(line.parts[0].cells).toEqual([80, null]);
    void makeExam; void addPaper;
  });

  it("is on no template when it has saved some, but none for this class (not on the default, which would print its subjects as missing)", async () => {
    const { s, marksheets } = await setUp();
    // A template for Class 1 only: Class 5 is covered by none.
    const made = await request(app)
      .post("/api/v1/documents/marksheet/templates")
      .set(auth(s.token))
      .send({ name: "Class 1 only", classIds: [s.class1.id], studentFields: [{ key: "name", label: "Student Name", size: "full" }], columns: [{ label: "TERM - I", counts: 100, exam: EXAM.name }], subjects: [{ name: "English", parts: [{ name: "", cells: [100] }] }], summary: [{ key: "total", label: "Total marks" }], tableTitle: null, totalColumn: null, totalRow: "Total", percentageRow: null, summaryPairs: false });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const res = await marksheets(s.tokens.meena);
    expect(res.status, JSON.stringify(res.body)).toBe(409);
    expect(res.body.code).toBe("NO_TEMPLATE");
  });

});
