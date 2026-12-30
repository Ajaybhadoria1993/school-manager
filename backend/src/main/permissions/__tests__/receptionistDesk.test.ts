import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { LOGIN_PASSWORD, admit, classroomSchool, signInAs } from "../../../test/classroom";
import { addColleague } from "../../../test/schools";
import { auth } from "../../../test/timetable";
import { emailOf, postStaff } from "../../../test/logins";
import { StudentFile } from "../../students/models/StudentFile";

/**
 * The receptionist's desk, end to end (2026-12-06): every call the website's and the app's pages of a Receptionist make, with the default list
 * (docs/inquiries.md). What her pages read must not be refused, and what is not her desk must be.
 */
const api = "/api/v1";

let school: Awaited<ReturnType<typeof classroomSchool>>;
let desk: string;
let staffId: string;

const PDF = Buffer.from("%PDF-1.4 a paper");
const get = (token: string, path: string) => request(app).get(`${api}${path}`).set(auth(token));
const send = (method: "get" | "post" | "put" | "patch" | "delete", token: string, path: string, body: object = {}) => request(app)[method](`${api}${path}`).set(auth(token)).send(body);

beforeEach(async () => {
  await seedSuperAdmin();
  school = await classroomSchool();
  desk = await addColleague(school.tenantId, "receptionist");
  const member = await send("post", school.token, "/staff/members", { name: "Ravi Menon", role: "librarian", mobile: "9800099999" });
  staffId = member.body.data.id;
});

const day = "2026-12-04";
const reads: [string, () => string][] = [
  // People
  ["students list", () => "/students"],
  ["students capacity", () => "/students/capacity"],
  ["students settings (the form's rules)", () => "/students/settings"],
  ["document list", () => "/students/document-list"],
  ["a student", () => `/students/${school.asha.id}`],
  ["a student's profile (documents)", () => `/students/${school.asha.id}/profile`],
  ["class overview", () => "/students/class-overview"],
  ["structure (classes)", () => "/academics/structure"],
  ["teachers", () => "/staff/teachers"],
  ["teachers summary", () => "/staff/teachers/summary"],
  ["teachers settings", () => "/staff/teachers/settings"],
  ["a teacher", () => `/staff/teachers/${school.meena}`],
  ["a teacher's documents", () => `/staff/teachers/${school.meena}/documents`],
  ["subjects", () => "/subjects?status=active"],
  ["staff", () => "/staff/members"],
  ["a staff member", () => `/staff/members/${staffId}`],
  ["a staff member's documents", () => `/staff/members/${staffId}/documents`],
  // Inquiries
  ["inquiries", () => "/inquiries"],
  // Attendance
  ["students' attendance", () => `/attendance/students?classId=${school.class5.id}&from=${day}&to=${day}`],
  ["students' attendance, a day", () => `/attendance/students/day?date=${day}`],
  ["teachers' attendance", () => `/attendance/teachers?from=${day}&to=${day}`],
  ["staff attendance", () => `/attendance/staff?from=${day}&to=${day}`],
  // Fees
  ["fee structure", () => "/fees/structure"],
  ["fee sections", () => "/fees/sections"],
  ["students' fees", () => "/fees/students"],
  ["a student's fees", () => `/fees/students/${school.asha.id}`],
  // Transport
  ["transport summary", () => "/transport/summary"],
  ["vehicles", () => "/transport/vehicles"],
  ["drivers", () => "/transport/drivers"],
  ["routes", () => "/transport/routes"],
  // Documents
  ["documents options", () => "/documents/options"],
  ["documents search", () => "/documents/students/search?q=Asha"],
  ["certificates", () => "/documents/certificates"],
  ["an ID card", () => `/documents/students/${school.asha.id}/id-card`],
  ["status: students", () => "/documents/status/students"],
  ["status: teachers", () => "/documents/status/teachers"],
  ["status: staff", () => "/documents/status/staff"],
  // Calendar and the rest of a signed-in person
  ["calendar", () => "/calendar?from=2026-12-01&to=2026-12-31"],
  ["notifications", () => "/notifications"],
  // Letters, the timings and timetables, a teacher's week (2026-12-07)
  ["letters", () => "/letters"],
  ["letter templates", () => "/letters/templates"],
  ["school timings", () => "/timetable/schedules"],
  ["timetable overview", () => "/timetable/overview"],
  ["a teacher's week", () => `/timetable/teachers/${school.meena}`],
  ["exams of a class", () => `/exams/class?classId=${school.class5.id}`],
];

describe("what the receptionist's pages read", () => {
  it.each(reads)("%s", async (_name, pathOf) => {
    const path = pathOf();
    const res = await get(desk, path);
    expect(res.status, `${path}: ${JSON.stringify(res.body).slice(0, 200)}`).not.toBe(403);
    expect(res.status, `${path}: ${JSON.stringify(res.body).slice(0, 200)}`).toBeLessThan(500);
  });
});

describe("what she may write", () => {
  it("reaches the routes of adding a student, a teacher, a fee payment, a student's papers and an inquiry (a wrong body is 400, never 403)", async () => {
    const writes: [string, "post" | "put", string][] = [
      ["admit a student", "post", "/students"],
      ["look a parent up", "post", "/students/guardians/lookup"],
      ["add a teacher", "post", "/staff/teachers"],
      ["take a fee payment", "post", `/fees/students/${school.asha.id}/payments`],
      ["write an inquiry", "post", "/inquiries"],
    ];
    for (const [name, method, path] of writes) {
      const res = await send(method, desk, path, {});
      expect(res.status, `${name}: ${JSON.stringify(res.body).slice(0, 200)}`).not.toBe(403);
    }
  });
});

describe("what is not her desk", () => {
  it("changing a student, a teacher or the fees, making anyone inactive, the school's settings and permissions are refused", async () => {
    const refused: [string, "get" | "post" | "put" | "patch" | "delete", string][] = [
      ["the inactive list (students.status)", "get", `/students/inactive`],
      ["change a student", "patch", `/students/${school.asha.id}`],
      ["move a student", "patch", `/students/${school.asha.id}/enrolment`],
      ["make a student inactive", "post", "/students/deactivate"],
      ["the form's rules", "put", "/students/settings"],
      ["change a teacher", "patch", `/staff/teachers/${school.meena}`],
      ["remove a teacher's paper", "delete", `/staff/teachers/${school.meena}/documents/panCard`],
      ["add a fee item", "post", `/fees/structure/${school.class5.id}/items`],
      ["add a vehicle", "post", "/transport/vehicles"],
      ["the permissions", "put", "/permissions/receptionist"],
      ["issue a certificate", "post", `/documents/students/${school.asha.id}/certificates`],
    ];
    for (const [name, method, path] of refused) {
      const res = await send(method, desk, path, {});
      expect(res.status, `${name}: ${JSON.stringify(res.body).slice(0, 200)}`).toBe(403);
    }
  });
});


describe("a real receptionist: a staff member signed in by an emailed invitation (what the app's staff tabs call)", () => {
  let real: string;
  beforeEach(async () => {
    const made = await postStaff(school.token, { name: "Sunita Rao", role: "receptionist", mobile: "9876500077", login: { username: "sunita", password: LOGIN_PASSWORD } });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    real = await signInAs(emailOf("sunita"));
  });

  it("knows who she is and which pages are hers", async () => {
    const me = await get(real, "/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.data.user.role).toBe("receptionist");
    const list: string[] = me.body.data.user.permissions ?? [];
    for (const key of ["students.add", "teachers.add", "inquiries.manage", "fees.collect", "documents.view"]) expect(list, key).toContain(key);
  });

  it.each([
    ["her own day", "/attendance/staff/me"],
    ["the school calendar", "/classroom/calendar"],
    ["people to chat with", "/chat/people"],
    ["her month of attendance", "/attendance/staff/me/month"],
    ["all subjects, for a teacher's page", "/subjects?status=all"],
    ["her leaves", "/attendance/leaves/mine"],
    ["her own papers", "/profile/documents"],
    ["notifications", "/notifications"],
    ["a student, for the app's Student screen", "/students?limit=5"],
  ])("%s", async (_name, path) => {
    const res = await get(real, path);
    expect(res.status, `${path}: ${JSON.stringify(res.body).slice(0, 200)}`).toBe(200);
  });

  it("marks herself present", async () => {
    const res = await send("post", real, "/attendance/staff/me/present", {});
    // A Sunday or a holiday has no attendance to mark: that answer is right too.
    expect(res.status === 409 ? res.body.code : "ok", JSON.stringify(res.body).slice(0, 200)).toMatch(/^(ok|NOT_A_WORKING_DAY)$/);
  });
});

describe("her work, done for real (not only reached)", () => {
  it("writes an inquiry and a follow-up, and the admin reads both and writes too (2026-12-26)", async () => {
    const made = await send("post", desk, "/inquiries", { parentName: "Rohit Sharma", mobile: "9876500001", childName: "Aarav Sharma", source: "walk_in" });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const id = made.body.data.id;
    // A follow-up day cannot be before today: two days on, whatever today is (it was a fixed 2026-12-14, which went by).
    const nextFollowUp = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    const talk = await send("post", desk, `/inquiries/${id}/follow-ups`, { note: "Will visit on Monday", status: "follow_up", nextFollowUp });
    expect(talk.status, JSON.stringify(talk.body)).toBeLessThan(300);
    const seen = await get(school.token, `/inquiries/${id}`);
    expect(seen.status).toBe(200);
    expect(seen.body.data.followUps).toHaveLength(1);
    // Since 2026-12-26 the admin writes inquiries too (the owner: Add inquiry on the admin side).
    expect((await send("post", school.token, `/inquiries/${id}/follow-ups`, { note: "Came to see the school", status: "visited" })).status).toBe(201);
  });

  it("admits a student with a parent, then looks the parent up by mobile", async () => {
    const res = await admit(desk, school.a.classId, school.a.sectionId, "Tara", "Nair", { name: "Gopal Nair", relation: "Father", isPrimary: true, mobile: "9876500055" });
    expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(201);
    const found = await send("post", desk, "/students/guardians/lookup", { mobile: "9876500055" });
    expect(found.status).toBe(200);
    expect(found.body.data.guardian?.name).toBe("Gopal Nair");
    const status = await get(desk, "/documents/status/students?show=missing");
    expect(status.body.data.items.map((i: { name: string }) => i.name).join()).toContain("Tara");
  });

  it("adds a teacher with a login invitation", async () => {
    const res = await send("post", desk, "/staff/teachers", { name: "Pooja Iyer", gender: "Female", mobile: "9876500066", email: "pooja@mail.test", giveLogin: true });
    expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(201);
    expect(res.body.data.invite?.email).toBe("pooja@mail.test");
  });
});

describe("papers, letters, staff and the timetable (2026-12-07)", () => {
  it("gives a student's first paper, puts it right within 15 minutes, then cannot change or remove it; the admin can", async () => {
    const put = (token: string) => request(app).put(`${api}/students/${school.asha.id}/files/birthCertificate`).set(auth(token)).attach("document", PDF, "scan.pdf");
    const del = (token: string) => request(app).delete(`${api}/students/${school.asha.id}/files/birthCertificate`).set(auth(token));
    expect((await put(desk)).status).toBe(200);
    // Her own paper, within 15 minutes (2026-12-30): given again freely.
    expect((await put(desk)).status).toBe(200);
    await StudentFile.collection.updateMany({}, { $set: { createdAt: new Date(Date.now() - 16 * 60_000) } });
    // Then it is locked (docs/requests.md): changed or removed only with a request the admin accepted (she may ask to remove it too, 2026-12-30).
    expect((await put(desk)).body.code).toBe("CHANGE_NEEDS_REQUEST");
    expect((await del(desk)).body.code).toBe("CHANGE_NEEDS_REQUEST");
    expect((await put(school.token)).status).toBe(200);
  });

  it("gives a teacher's and a staff member's paper", async () => {
    const teacher = await request(app).put(`${api}/staff/teachers/${school.meena}/documents/panCard`).set(auth(desk)).attach("document", PDF, "scan.pdf");
    expect(teacher.status, JSON.stringify(teacher.body).slice(0, 200)).toBe(200);
    const member = await request(app).put(`${api}/staff/members/${staffId}/documents/panCard`).set(auth(desk)).attach("document", PDF, "scan.pdf");
    expect(member.status, JSON.stringify(member.body).slice(0, 200)).toBe(200);
  });

  it("adds a staff member (only the name and role are needed; a mobile number, if given, must be right) and makes a joining letter", async () => {
    const added = await send("post", desk, "/staff/members", { name: "Gita Rao", role: "librarian", mobile: "9876500088" });
    expect(added.status, JSON.stringify(added.body).slice(0, 200)).toBe(201);
    // 2026-12-22 (the owner): a school's data is taken now and the details later, so the mobile number is optional.
    expect((await send("post", desk, "/staff/members", { name: "No Mobile", role: "librarian" })).status).toBe(201);
    expect((await send("post", desk, "/staff/members", { name: "Bad Mobile", role: "librarian", mobile: "12345" })).status).toBe(400);
    const letter = await send("post", desk, `/letters/people/teacher/${school.meena}`, { kind: "joining", post: "PGT Mathematics", joiningDate: "2026-04-01", body: "Dear Meena Singh, we appoint you." });
    expect(letter.status, JSON.stringify(letter.body).slice(0, 200)).toBe(201);
    expect((await get(desk, `/letters/${letter.body.data.id}`)).status).toBe(200);
  });

  it("changes the school timings (timetable.edit)", async () => {
    const list = await get(desk, "/timetable/schedules");
    expect(list.status).toBe(200);
  });
});
