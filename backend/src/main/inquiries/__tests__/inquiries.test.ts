import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { addColleague } from "../../../test/schools";
import { auth } from "../../../test/timetable";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { Inquiry } from "../models/Inquiry";

/** Admission inquiries (docs/inquiries.md): the receptionist writes what a parent says, the admin sees all, a follow-up keeps the history. */
const api = "/api/v1/inquiries";
const tomorrow = () => new Date(Date.now() + 86_400_000 + 5.5 * 3_600_000).toISOString().slice(0, 10);
const family = { parentName: "Rohit Sharma", mobile: "9876500001", childName: "Aarav Sharma", source: "walk_in" };

let school: Awaited<ReturnType<typeof classroomSchool>>;
let reception: string;
let accountant: string;

const post = (token: string, path: string, body: object = {}) => request(app).post(`${api}${path}`).set(auth(token)).send(body);
const put = (token: string, path: string, body: object = {}) => request(app).put(`${api}${path}`).set(auth(token)).send(body);
const get = (token: string, path = "") => request(app).get(`${api}${path}`).set(auth(token));
const write = async (token: string, body: object = family) => (await post(token, "", body)).body.data as { id: string; number: string; children: { id: string; name: string }[] };

beforeEach(async () => {
  await seedSuperAdmin();
  school = await classroomSchool();
  reception = await addColleague(school.tenantId, "receptionist");
  accountant = await addColleague(school.tenantId, "accountant");
});

describe("who may use the inquiries", () => {
  it("a receptionist has them from the start (the desk's default), the admin always, and a kind without the permission gets 403", async () => {
    expect((await post(reception, "", family)).status).toBe(201);
    expect((await get(reception)).status).toBe(200);
    expect((await get(school.token)).status).toBe(200);
    expect((await get(accountant)).status).toBe(403);
    expect((await post(accountant, "", family)).status).toBe(403);
  });

  it("seeing and writing are two permissions: a school can let someone read the inquiries only", async () => {
    const made = await write(reception);
    await request(app).put("/api/v1/permissions/receptionist").set(auth(school.token)).send({ permissions: ["inquiries.view"] });
    expect((await get(reception)).status).toBe(200);
    expect((await post(reception, "", family)).status).toBe(403);
    expect((await put(reception, `/${made.id}`, { notes: "x" })).status).toBe(403);
    expect((await post(reception, `/${made.id}/follow-ups`, { note: "called" })).status).toBe(403);
  });
});

describe("the days the families came on", () => {
  it("lists only the inquiries written on those days; the numbers of the tabs stay the whole", async () => {
    await write(reception);
    const day = (n: number) => new Date(Date.now() + n * 86_400_000 + 5.5 * 3_600_000).toISOString().slice(0, 10);
    expect((await get(reception, `?from=${day(0)}&to=${day(0)}`)).body.data.total).toBe(1);
    const before = (await get(reception, `?from=${day(-30)}&to=${day(-1)}`)).body.data;
    expect(before.total).toBe(0);
    expect(before.counts.kinds.student).toBe(1);
    expect((await get(reception, `?from=${day(0)}`)).status).toBe(400);
  });
});

describe("the admin writes too (2026-12-26, the owner: Add inquiry on the admin side as well)", () => {
  it("the school admin and the principal see every inquiry, and write, change and follow one up like the desk; the desk sees what they wrote", async () => {
    const made = await write(reception);
    const principal = await addColleague(school.tenantId, "principal");
    for (const [i, token] of [school.token, principal].entries()) {
      expect((await get(token)).status).toBe(200);
      expect((await get(token, `/${made.id}`)).body.data.number).toBe("INQ-0001");
      const theirs = await post(token, "", { ...family, mobile: `987650009${i}` });
      expect(theirs.status).toBe(201);
      expect((await get(reception, `/${theirs.body.data.id}`)).status).toBe(200);
      expect((await put(token, `/${made.id}`, { notes: "Called back" })).status).toBe(200);
      expect((await post(token, `/${made.id}/follow-ups`, { note: "called" })).status).toBe(201);
    }
    expect((await get(reception, `/${made.id}`)).body.data).toMatchObject({ notes: "Called back" });
    expect((await get(reception)).body.data.total).toBe(3);
  });

  it("the school admin admits a family's child, and the inquiry is closed", async () => {
    const made = await write(reception);
    const done = await post(school.token, `/${made.id}/admitted`, { studentId: school.asha.id });
    expect(done.body.data).toMatchObject({ status: "admitted", children: [{ admittedStudentId: school.asha.id }] });
  });
});

describe("another school's reception", () => {
  it("cannot read, change, follow up or close an inquiry of this school (404, nothing changes)", async () => {
    const made = await write(reception);
    const other = await classroomSchool("Moonrise Public School", "moon.");
    const stranger = await addColleague(other.tenantId, "receptionist");
    expect((await get(stranger, `/${made.id}`)).status).toBe(404);
    expect((await put(stranger, `/${made.id}`, { notes: "Theirs" })).status).toBe(404);
    expect((await post(stranger, `/${made.id}/follow-ups`, { note: "Hello" })).status).toBe(404);
    expect((await post(stranger, `/${made.id}/admitted`, { studentId: other.asha.id })).status).toBe(404);
    expect((await get(stranger)).body.data.items).toHaveLength(0);
    expect((await get(reception, `/${made.id}`)).body.data).toMatchObject({ status: "new", notes: null, followUps: [] });
  });
});

describe("writing an inquiry", () => {
  it("keeps the family and the child, numbers it INQ-0001 and onwards, and the admin sees what the receptionist wrote", async () => {
    const first = await write(reception, { ...family, email: "Rohit@Mail.Test", childDob: "2021-05-04", childGender: "male", session: "2027-2028", previousSchool: "Little Stars", notes: "Wants a bus" });
    const second = await write(reception, { ...family, childName: "Diya Sharma" });
    expect(first.number).toBe("INQ-0001");
    expect(second.number).toBe("INQ-0002");
    const seen = (await get(school.token, `/${first.id}`)).body.data;
    // A body of the older apps (one child, its boxes on the inquiry) is kept as a list of one (2026-12-29).
    expect(seen).toMatchObject({ parentName: "Rohit Sharma", mobile: "9876500001", email: "rohit@mail.test", childName: "Aarav Sharma", session: "2027-2028", status: "new", createdBy: "Colleague", followUps: [] });
    expect(seen.children).toEqual([{ id: expect.any(String), name: "Aarav Sharma", dob: "2021-05-04", gender: "male", classId: null, className: null, previousSchool: "Little Stars", admittedStudentId: null }]);
    expect((await get(school.token)).body.data.items).toHaveLength(2);
  });

  it("the class asked for is the school's own class by its name, or a name typed when the school has no such class", async () => {
    const asked = await write(reception, { ...family, classId: school.class5.id });
    expect((await get(reception, `/${asked.id}`)).body.data.children[0]).toMatchObject({ classId: school.class5.id, className: "Class 5" });
    const typed = await write(reception, { ...family, childName: "Tara", className: "Nursery" });
    expect((await get(reception, `/${typed.id}`)).body.data.children[0]).toMatchObject({ classId: null, className: "Nursery" });
    const bad = await post(reception, "", { ...family, childName: "Zoya", classId: "6af2b7c87fdf3025aeb6d521" });
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe("CLASS_NOT_FOUND");
  });

  it("refuses what cannot be kept: no mobile, a wrong mobile, no child, a day gone for the follow-up", async () => {
    expect((await post(reception, "", { parentName: "A", childName: "B" })).status).toBe(400);
    expect(((await post(reception, "", { parentName: "A", childName: "B" })).body.details as { path: string; message: string }[])).toEqual([{ path: "mobile", message: "Enter a 10-digit mobile number starting with 6, 7, 8 or 9" }]);
    expect((await post(reception, "", { ...family, mobile: "12345" })).status).toBe(400);
    expect((await post(reception, "", { ...family, childName: "" })).status).toBe(400);
    expect((await post(reception, "", { ...family, nextFollowUp: "2020-01-01" })).status).toBe(400);
    expect((await post(reception, "", { ...family, childName: "<b>x</b>" })).status).toBe(400);
  });

  it("a number typed with +91 is kept as its 10 digits, and the same child of the same number is not written twice while the inquiry is open", async () => {
    const made = await write(reception, { ...family, mobile: "+91 98765 00001" });
    expect((await get(reception, `/${made.id}`)).body.data.mobile).toBe("9876500001");
    const again = await post(reception, "", { ...family, childName: "aarav sharma" });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("INQUIRY_EXISTS");
    // A child who is not interested any more may inquire again.
    await put(reception, `/${made.id}`, { status: "not_interested" });
    expect((await post(reception, "", family)).status).toBe(201);
  });
});

describe("the list", () => {
  it("searches by the parent, the child, the mobile or the number, filters by status, and counts them all", async () => {
    const a = await write(reception);
    await write(reception, { ...family, parentName: "Neha Jain", mobile: "9876500002", childName: "Ira Jain" });
    await put(reception, `/${a.id}`, { status: "visited" });
    expect((await get(reception, "?search=jain")).body.data.items.map((i: { childName: string }) => i.childName)).toEqual(["Ira Jain"]);
    expect((await get(reception, "?search=9876500001")).body.data.items).toHaveLength(1);
    expect((await get(reception, "?search=INQ-0002")).body.data.items[0].childName).toBe("Ira Jain");
    expect((await get(reception, "?status=visited")).body.data.items).toHaveLength(1);
    const counts = (await get(reception)).body.data.counts;
    expect(counts).toMatchObject({ all: 2, open: 2, byStatus: { new: 1, visited: 1, admitted: 0 } });
  });

  it("the follow-ups due: today, late, and later, by the day set, only for inquiries still open", async () => {
    const today = await write(reception, { ...family, nextFollowUp: todayInIndia() });
    const later = await write(reception, { ...family, childName: "Ira", nextFollowUp: tomorrow() });
    const closed = await write(reception, { ...family, childName: "Mohit", nextFollowUp: todayInIndia() });
    await put(reception, `/${closed.id}`, { status: "not_interested" });
    expect((await get(reception, "?due=today")).body.data.items.map((i: { id: string }) => i.id)).toEqual([today.id]);
    expect((await get(reception, "?due=upcoming")).body.data.items.map((i: { id: string }) => i.id)).toEqual([later.id]);
    expect((await get(reception, "?due=overdue")).body.data.items).toHaveLength(0);
    expect((await get(reception)).body.data.counts).toMatchObject({ dueToday: 1, overdue: 0 });
  });

  it("pages of the asked size, the newest inquiry first", async () => {
    for (const child of ["One", "Two", "Three"]) await write(reception, { ...family, childName: child });
    const page = (await get(reception, "?limit=2")).body.data;
    expect(page.items.map((i: { childName: string }) => i.childName)).toEqual(["Three", "Two"]);
    expect(page).toMatchObject({ total: 3, hasMore: true });
    expect((await get(reception, "?limit=2&page=2")).body.data).toMatchObject({ hasMore: false });
  });
});

describe("changing an inquiry and following it up", () => {
  it("a change keeps what was not sent, and takes a box away when null is sent", async () => {
    const made = await write(reception, { ...family, notes: "Wants a bus", nextFollowUp: tomorrow() });
    const child = made.children[0];
    const changed = (await put(reception, `/${made.id}`, { children: [{ id: child.id, name: child.name, previousSchool: "Little Stars" }], notes: null, nextFollowUp: null })).body.data;
    expect(changed).toMatchObject({ notes: null, nextFollowUp: null, parentName: "Rohit Sharma", children: [{ id: child.id, previousSchool: "Little Stars" }] });
    expect((await put(reception, `/${made.id}`, {})).status).toBe(400);
  });

  it("a follow-up keeps what was said and who said it, newest first; a New inquiry that was talked about becomes Follow-up; the next day and status can be set with it", async () => {
    const made = await write(reception);
    const first = (await post(reception, `/${made.id}/follow-ups`, { note: "Rang them, will visit on Saturday", nextFollowUp: tomorrow() })).body.data;
    expect(first.status).toBe("follow_up");
    expect(first.nextFollowUp).toBe(tomorrow());
    const second = (await post(reception, `/${made.id}/follow-ups`, { note: "Visited, liked the school", status: "visited" })).body.data;
    expect(second.status).toBe("visited");
    expect(second.nextFollowUp).toBe(tomorrow());
    expect(second.followUps.map((f: { note: string }) => f.note)).toEqual(["Visited, liked the school", "Rang them, will visit on Saturday"]);
    expect(second.followUps[0]).toMatchObject({ by: "Colleague", status: "visited" });
    expect(second).toMatchObject({ followUpCount: 2, lastTalk: { note: "Visited, liked the school" } });
  });

  it("closing an inquiry (not interested) clears its next follow-up, and a note is needed for a follow-up", async () => {
    const made = await write(reception, { ...family, nextFollowUp: tomorrow() });
    const closed = (await post(reception, `/${made.id}/follow-ups`, { note: "Joined another school", status: "not_interested" })).body.data;
    expect(closed).toMatchObject({ status: "not_interested", nextFollowUp: null });
    expect((await post(reception, `/${made.id}/follow-ups`, { note: "" })).status).toBe(400);
  });

  it("an inquiry that is already past its follow-up day says so (overdue)", async () => {
    const made = await write(reception, { ...family, nextFollowUp: tomorrow() });
    await Inquiry.updateOne({ _id: made.id, tenantId: school.tenantId }, { $set: { nextFollowUp: "2020-01-01" } });
    expect((await get(reception, `/${made.id}`)).body.data.overdue).toBe(true);
    expect((await get(reception, "?due=overdue")).body.data.items).toHaveLength(1);
  });

  it("admitting the child points the inquiry at the student and closes it, with a line in its history", async () => {
    const made = await write(reception);
    const done = (await post(reception, `/${made.id}/admitted`, { studentId: school.asha.id })).body.data;
    expect(done).toMatchObject({ status: "admitted", children: [{ admittedStudentId: school.asha.id }], nextFollowUp: null });
    expect(done.followUps[0]).toMatchObject({ note: "Admitted to the school", status: "admitted" });
    const wrong = await post(reception, `/${made.id}/admitted`, { studentId: "6af2b7c87fdf3025aeb6d521" });
    expect(wrong.status).toBe(400);
    expect(wrong.body.code).toBe("STUDENT_NOT_FOUND");
  });

  it("an inquiry that is not there is 404 before its body is read", async () => {
    const none = "6af2b7c87fdf3025aeb6d521";
    expect((await put(reception, `/${none}`, { notes: "" })).status).toBe(404);
    expect((await post(reception, `/${none}/follow-ups`, {})).status).toBe(404);
    expect((await post(reception, `/${none}/admitted`, {})).status).toBe(404);
    expect((await get(reception, `/${none}`)).status).toBe(404);
  });
});

describe("far-off days (QA 2026-12-12)", () => {
  const yearsFromToday = (years: number) => `${Number(todayInIndia().slice(0, 4)) + years}${todayInIndia().slice(4)}`;

  it("a child's date of birth more than 25 years back is refused (a typed 1990), on writing and on changing", async () => {
    const res = await post(reception, "", { ...family, childDob: "1990-01-01" });
    expect(res.status).toBe(400);
    expect(res.body.details[0]).toMatchObject({ path: "children.0.dob", message: "The child cannot be more than 25 years old" });
    const made = await write(reception);
    const child = { id: made.children[0].id, name: made.children[0].name };
    const changed = await put(reception, `/${made.id}`, { children: [{ ...child, dob: "1990-01-01" }] });
    expect(changed.status).toBe(400);
    expect((await put(reception, `/${made.id}`, { children: [{ ...child, dob: "2021-05-10" }] })).status).toBe(200);
  });

  it("a follow-up day more than a year ahead is refused, on writing, changing and a follow-up", async () => {
    const far = yearsFromToday(2);
    const res = await post(reception, "", { ...family, nextFollowUp: far });
    expect(res.status).toBe(400);
    expect(res.body.details[0]).toMatchObject({ path: "nextFollowUp", message: "The follow-up day cannot be more than a year away" });
    const made = await write(reception);
    expect((await put(reception, `/${made.id}`, { nextFollowUp: far })).status).toBe(400);
    expect((await post(reception, `/${made.id}/follow-ups`, { note: "Called", nextFollowUp: far })).status).toBe(400);
    expect((await post(reception, `/${made.id}/follow-ups`, { note: "Called", nextFollowUp: tomorrow() })).status).toBe(201);
  });
});
