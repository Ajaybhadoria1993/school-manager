import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool, LOGIN_PASSWORD, signInAs } from "../../../test/classroom";
import { emailOf, postStaff } from "../../../test/logins";
import { addColleague, createSchool } from "../../../test/schools";
import { auth } from "../../../test/timetable";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { NotificationService } from "../../notifications/services/notification.service";
import { StaffMember } from "../../staff/models/StaffMember";
import { todayInIndia } from "../../students/schemas/students.schemas";

/**
 * Letters (2026-11-29, the owner: "ek tab banao jis m teacher ka joining letter bana sake aur download kar sake, teacher side bhi wo apna joining
 * letter dekh paye... aur koi teacher ya staff jaye to experience letter"). The school makes a joining letter for a teacher or a staff member who
 * works there and an experience letter for one who has left, from the wording it chose in Settings, changed for that person if it likes. A letter is
 * numbered, never edited or deleted: a wrong one is cancelled with a reason and made again. The person reads their own letters from their login.
 */
const api = "/api/v1/letters";
const get = (token: string, path = "") => request(app).get(`${api}${path}`).set(auth(token));
const post = (token: string, path: string, body: object = {}) => request(app).post(`${api}${path}`).set(auth(token)).send(body);
const put = (token: string, path: string, body: object = {}) => request(app).put(`${api}${path}`).set(auth(token)).send(body);
const del = (token: string, path: string) => request(app).delete(`${api}${path}`).set(auth(token));
const paths = (res: request.Response) => (res.body.details as { path: string }[]).map((d) => d.path);

const joining = (over: object = {}) => ({ kind: "joining", post: "PGT Mathematics", joiningDate: "2026-04-01", salary: "Rs. 25,000 per month", body: "Dear Meena Singh,\n\nWe appoint you.", ...over });
const experience = (over: object = {}) => ({ kind: "experience", post: "TGT Science", joiningDate: "2024-04-01", lastDay: todayInIndia(), body: "To whom it may concern,\n\nDev Patel worked here.", ...over });

interface Person {
  key: string;
  type: "teacher" | "staff";
  id: string;
  name: string;
  post: string;
  working: boolean;
  alsoTeaches: boolean;
  teacherId: string | null;
  hasLogin: boolean;
  joiningDate: string | null;
  joining: { id: string; number: string; issuedOn: string } | null;
  experience: { id: string; number: string; issuedOn: string } | null;
}
const people = async (token: string) => (await get(token)).body.data.people as Person[];
const personOf = async (token: string, name: string) => (await people(token)).find((p) => p.name === name)!;

/** The classroom school (teachers Meena, Dev and Kiran, all with logins) with a receptionist who signs in and a peon who does not. */
async function school() {
  const s = await classroomSchool();
  const rita = (await postStaff(s.token, { name: "Rita Das", role: "receptionist", mobile: "9876500001", joiningDate: "2026-06-15", login: { username: "sun.rita", password: LOGIN_PASSWORD } })).body.data as { id: string };
  const hari = (await postStaff(s.token, { name: "Hari Lal", role: "peon" })).body.data as { id: string };
  return { ...s, rita: rita.id, hari: hari.id, tokens: { ...s.tokens, rita: await signInAs(emailOf("sun.rita")) } };
}
const leave = (token: string, teacherId: string) => request(app).patch(`/api/v1/staff/teachers/${teacherId}`).set(auth(token)).send({ isActive: false });

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("the list of everyone", () => {
  it("has every teacher and staff member once, with their post, joining day and which letters they have", async () => {
    const s = await school();
    const res = await get(s.token);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.schoolName).toBe("Sunrise Public School");
    expect((res.body.data.people as Person[]).map((p) => p.name)).toEqual(["Dev Patel", "Hari Lal", "Kiran Rao", "Meena Singh", "Rita Das"]);
    expect(await personOf(s.token, "Meena Singh")).toMatchObject({ key: `t:${s.meena}`, type: "teacher", id: s.meena, post: "Teacher", working: true, alsoTeaches: false, hasLogin: true, joiningDate: null, joining: null, experience: null });
    expect(await personOf(s.token, "Rita Das")).toMatchObject({ key: `s:${s.rita}`, type: "staff", id: s.rita, post: "Receptionist", hasLogin: true, joiningDate: "2026-06-15" });
    expect(await personOf(s.token, "Hari Lal")).toMatchObject({ type: "staff", hasLogin: false });
  });

  it("shows a staff member who also teaches once, as staff, and a letter asked for their teacher record is theirs", async () => {
    const s = await school();
    const neha = (await postStaff(s.token, { name: "Neha Joshi", role: "vice_principal", alsoTeacher: true, mobile: "9876500002", designation: "Vice Principal", login: { username: "sun.neha", password: LOGIN_PASSWORD } })).body.data as { id: string };
    const found = (await people(s.token)).filter((p) => p.name === "Neha Joshi");
    expect(found).toHaveLength(1);
    const teacherId = (await StaffMember.findOne({ _id: neha.id, tenantId: s.tenantId }).lean())!.teacherId!.toString();
    // Their teacher record is named too, so the Teacher page can lead here.
    expect(found[0]).toMatchObject({ type: "staff", id: neha.id, teacherId, alsoTeaches: true, post: "Vice Principal" });
    expect(await personOf(s.token, "Meena Singh")).toMatchObject({ teacherId: s.meena });

    const sent = await post(s.token, `/people/teacher/${teacherId}`, joining({ post: "Vice Principal", body: "Dear Neha," }));
    expect(sent.status, JSON.stringify(sent.body)).toBe(201);
    expect(sent.body.data.person).toMatchObject({ type: "staff", id: neha.id, name: "Neha Joshi" });
    expect((await post(s.token, `/people/staff/${neha.id}`, joining({ body: "Dear Neha," }))).body.code).toBe("LETTER_EXISTS");
    // Signed in as a teacher, they still find it.
    const mine = await get(await signInAs(emailOf("sun.neha")), "/me");
    expect(mine.body.data.items.map((l: { id: string }) => l.id)).toEqual([sent.body.data.id]);
  });
});

describe("a joining letter", () => {
  it("is numbered in order, keeps what it said, and is printed with the school's header and the principal's name", async () => {
    const s = await school();
    await request(app).put("/api/v1/documents/settings").set(auth(s.token)).send({ passPercent: 33, gradeBands: [{ min: 33, grade: "P" }, { min: 0, grade: "F" }], principalName: "R. K. Sharma" });
    const first = await post(s.token, `/people/teacher/${s.meena}`, joining({ probation: "6 months", timing: "8:00 AM to 2:00 PM" }));
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    expect(first.body.data).toMatchObject({
      kind: "joining",
      number: "JL/2026-2027/0001",
      issuedOn: todayInIndia(),
      status: "valid",
      body: "Dear Meena Singh,\n\nWe appoint you.",
      person: { type: "teacher", id: s.meena, name: "Meena Singh" },
      facts: { post: "PGT Mathematics", joiningDate: "2026-04-01", lastDay: null, salary: "Rs. 25,000 per month", probation: "6 months", timing: "8:00 AM to 2:00 PM" },
    });
    expect((await post(s.token, `/people/staff/${s.rita}`, joining({ body: "Dear Rita," }))).body.data.number).toBe("JL/2026-2027/0002");

    const ref = (await personOf(s.token, "Meena Singh")).joining;
    expect(ref).toEqual({ id: first.body.data.id, number: "JL/2026-2027/0001", issuedOn: todayInIndia() });

    const read = await get(s.token, `/${first.body.data.id}`);
    expect(read.status).toBe(200);
    expect(read.body.data).toMatchObject({ number: "JL/2026-2027/0001", principalName: "R. K. Sharma", school: { name: "Sunrise Public School" }, issuedBy: "Asha Verma" });
  });

  it("is only one at a time: a wrong one is cancelled with a reason, stays on record, and a new one takes the next number", async () => {
    const s = await school();
    const first = (await post(s.token, `/people/teacher/${s.meena}`, joining())).body.data;
    const again = await post(s.token, `/people/teacher/${s.meena}`, joining());
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("LETTER_EXISTS");

    expect((await post(s.token, `/${first.id}/cancel`, { reason: "  " })).status).toBe(400);
    const cancelled = await post(s.token, `/${first.id}/cancel`, { reason: "Wrong salary" });
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    expect(cancelled.body.data).toMatchObject({ status: "cancelled", cancelReason: "Wrong salary" });
    expect((await post(s.token, `/${first.id}/cancel`, { reason: "Again" })).body.code).toBe("LETTER_CANCELLED");
    expect((await personOf(s.token, "Meena Singh")).joining).toBeNull();

    const second = await post(s.token, `/people/teacher/${s.meena}`, joining({ salary: "Rs. 26,000 per month" }));
    expect(second.body.data.number).toBe("JL/2026-2027/0002");
    expect((await get(s.token, `/${first.id}`)).body.data.status).toBe("cancelled");
  });

  it("sent twice at the same moment is made once", async () => {
    const s = await school();
    const both = await Promise.all([post(s.token, `/people/teacher/${s.meena}`, joining()), post(s.token, `/people/teacher/${s.meena}`, joining())]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it("leaves out what was not written", async () => {
    const s = await school();
    const sent = await post(s.token, `/people/teacher/${s.meena}`, joining({ salary: "", probation: "  " }));
    expect(sent.body.data.facts).toMatchObject({ salary: null, probation: null, timing: null });
  });

  it("is refused with what is wrong: the post, the day, the wording, or a gap not filled in", async () => {
    const s = await school();
    const send = (over: object) => post(s.token, `/people/teacher/${s.meena}`, joining(over));
    for (const [over, path] of [
      [{ post: " " }, "post"],
      [{ joiningDate: "" }, "joiningDate"],
      [{ joiningDate: "2026-02-30" }, "joiningDate"],
      [{ body: "   " }, "body"],
      [{ body: "Dear Meena, your salary is {salary}." }, "body"],
      [{ kind: "warning" }, "kind"],
    ] as const) {
      const res = await send(over);
      expect(res.status, JSON.stringify(over)).toBe(400);
      expect(paths(res), JSON.stringify(over)).toContain(path);
    }
    // Who it is for is asked first (404 before 400).
    expect((await post(s.token, "/people/teacher/6af2b7c87fdf3025aeb6d521", {})).status).toBe(404);
    expect((await post(s.token, `/people/staff/${s.meena}`, joining())).status).toBe(404);
  });

  it("needs the school's academic year", async () => {
    const bare = await createSchool("Moonrise Public School");
    const teacher = (await request(app).post("/api/v1/staff/teachers").set(auth(bare.token)).send({ name: "Asha Rao" })).body.data.id as string;
    expect((await post(bare.token, `/people/teacher/${teacher}`, joining())).body.code).toBe("NO_ACADEMIC_YEAR");
  });
});

describe("an experience letter", () => {
  it("is for a person who has left, and a joining letter for one who works here", async () => {
    const s = await school();
    const early = await post(s.token, `/people/teacher/${s.kiran}`, experience());
    expect(early.status).toBe(409);
    expect(early.body.code).toBe("PERSON_STILL_WORKING");

    expect((await leave(s.token, s.kiran)).status).toBe(200);
    expect(await personOf(s.token, "Kiran Rao")).toMatchObject({ working: false });
    // The people who left come after the ones working here.
    expect((await people(s.token)).at(-1)!.name).toBe("Kiran Rao");
    expect((await post(s.token, `/people/teacher/${s.kiran}`, joining())).body.code).toBe("PERSON_LEFT");

    const made = await post(s.token, `/people/teacher/${s.kiran}`, experience());
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    expect(made.body.data).toMatchObject({ kind: "experience", number: "EL/2026-2027/0001", facts: { joiningDate: "2024-04-01", lastDay: todayInIndia(), salary: null } });
    expect((await personOf(s.token, "Kiran Rao")).experience).toMatchObject({ number: "EL/2026-2027/0001" });
  });

  it("needs a last working day that is not before the joining day and not in the future", async () => {
    const s = await school();
    await leave(s.token, s.kiran);
    for (const over of [{ lastDay: "" }, { lastDay: "2024-03-31" }, { lastDay: "2099-01-01" }]) {
      const res = await post(s.token, `/people/teacher/${s.kiran}`, experience(over));
      expect(res.status, JSON.stringify(over)).toBe(400);
      expect(paths(res)).toContain("lastDay");
    }
  });

  it("is for staff too", async () => {
    const s = await school();
    await request(app).patch(`/api/v1/staff/members/${s.rita}`).set(auth(s.token)).send({ isActive: false });
    expect((await post(s.token, `/people/staff/${s.rita}`, experience({ body: "Rita Das worked here." }))).status).toBe(201);
  });
});

describe("a person's own letters", () => {
  it("a teacher and a staff member read theirs, and nobody else's", async () => {
    const s = await school();
    const meena = (await post(s.token, `/people/teacher/${s.meena}`, joining())).body.data;
    const rita = (await post(s.token, `/people/staff/${s.rita}`, joining({ body: "Dear Rita," }))).body.data;

    const mine = await get(s.tokens.meena, "/me");
    expect(mine.status, JSON.stringify(mine.body)).toBe(200);
    expect(mine.body.data.items).toEqual([{ id: meena.id, kind: "joining", number: meena.number, issuedOn: todayInIndia() }]);
    expect((await get(s.tokens.rita, "/me")).body.data.items.map((l: { id: string }) => l.id)).toEqual([rita.id]);
    expect((await get(s.tokens.dev, "/me")).body.data.items).toEqual([]);
    expect((await get(s.tokens.ravi, "/me")).body.data.items).toEqual([]);

    const read = await get(s.tokens.meena, `/me/${meena.id}`);
    expect(read.body.data).toMatchObject({ number: meena.number, body: meena.body, school: { name: "Sunrise Public School" } });
    expect((await get(s.tokens.meena, `/me/${rita.id}`)).status).toBe(404);
    expect((await get(s.tokens.meena, `/${rita.id}`)).status).toBe(403);
    expect((await get(s.tokens.meena)).status).toBe(403);
  });

  it("a cancelled letter is no longer theirs to read", async () => {
    const s = await school();
    const letter = (await post(s.token, `/people/teacher/${s.meena}`, joining())).body.data;
    await post(s.token, `/${letter.id}/cancel`, { reason: "Wrong post" });
    expect((await get(s.tokens.meena, "/me")).body.data.items).toEqual([]);
    expect((await get(s.tokens.meena, `/me/${letter.id}`)).status).toBe(404);
  });

  it("is there for a person whose login is given after the letter", async () => {
    const s = await school();
    const asha = (await request(app).post("/api/v1/staff/members").set(auth(s.token)).send({ name: "Asha Rao", role: "librarian", mobile: "9876500042" })).body.data.id as string;
    await post(s.token, `/people/staff/${asha}`, joining({ body: "Dear Asha," }));
    const given = await request(app).post(`/api/v1/staff/members/${asha}/login`).set(auth(s.token)).send({ email: "asha.new@mail.test" });
    const token = new URL(given.body.data.invite.devInviteLink).searchParams.get("token");
    await request(app).post("/api/v1/auth/login-invite/accept").send({ token, password: LOGIN_PASSWORD });
    expect((await get(await signInAs("asha.new@mail.test"), "/me")).body.data.items).toHaveLength(1);
  });

  it("a joining letter rings the person's bell", async () => {
    const s = await school();
    await post(s.token, `/people/teacher/${s.meena}`, joining());
    await NotificationService.idle();
    const bell = (await request(app).get("/api/v1/notifications").set(auth(s.tokens.meena))).body.data.items;
    expect(bell[0]).toMatchObject({ kind: "letter.sent", title: "Your joining letter is ready", link: "/my-letters" });
  });
});

describe("a year that is over", () => {
  it("is only looked at: no letter or template is changed while it is open", async () => {
    const s = await school();
    // The running year is over.
    await AcademicYear.updateOne({ _id: s.yearId, tenantId: s.tenantId }, { $set: { status: "closed" } });
    const old = { ...auth(s.token), "X-Academic-Year": s.yearId };
    expect((await request(app).get(api).set(old)).status).toBe(200);
    const refused = await request(app).post(`${api}/people/teacher/${s.meena}`).set(old).send(joining());
    expect(refused.body.code).toBe("YEAR_READ_ONLY");
    expect((await request(app).put(`${api}/templates/joining-short/select`).set(old)).body.code).toBe("YEAR_READ_ONLY");
  });
});

describe("who may", () => {
  it("only the school admin and the principal until the school allows it: seeing is one permission, making another", async () => {
    const s = await school();
    const reception = await addColleague(s.tenantId, "management");
    const principal = await addColleague(s.tenantId, "principal");
    expect((await get(principal)).status).toBe(200);
    // The receptionist has the letters from the start (2026-12-07).
    expect((await get(await addColleague(s.tenantId, "receptionist"))).status).toBe(200);
    expect((await get(reception)).status).toBe(403);
    expect((await get(reception, "/templates")).status).toBe(403);

    const tell = (permissions: string[]) => request(app).put("/api/v1/permissions/management").set(auth(s.token)).send({ permissions });
    await tell(["letters.view"]);
    expect((await get(reception)).status).toBe(200);
    expect((await get(reception, "/templates")).status).toBe(200);
    expect((await post(reception, `/people/teacher/${s.meena}`, joining())).status).toBe(403);
    expect((await post(reception, "/templates", { kind: "joining", name: "Mine", body: "Dear {name}" })).status).toBe(403);

    await tell(["letters.manage"]);
    const sent = await post(reception, `/people/teacher/${s.meena}`, joining());
    expect(sent.status).toBe(201);
    expect((await get(reception, `/${sent.body.data.id}`)).status).toBe(200);
    expect((await post(reception, `/${sent.body.data.id}/cancel`, { reason: "Test" })).status).toBe(200);
  });
});

describe("the wording the school keeps (Settings > Letter templates)", () => {
  type Template = { key: string; kind: "joining" | "experience"; name: string; body: string; ready: boolean; changed: boolean; selected: boolean };
  const all = async (token: string) => (await get(token, "/templates")).body.data.templates as Template[];
  const used = async (token: string) => (await get(token)).body.data.templates as { joining: { key: string; body: string }; experience: { key: string; body: string } };

  it("starts with two ready ones of each kind, the first selected; the Letters page gets the selected ones", async () => {
    const s = await school();
    const templates = await all(s.token);
    expect(templates.map((t) => [t.kind, t.key, t.ready, t.selected])).toEqual([
      ["joining", "joining-formal", true, true],
      ["joining", "joining-short", true, false],
      ["experience", "experience-formal", true, true],
      ["experience", "experience-short", true, false],
    ]);
    expect(templates[0].body).toContain("{name}");
    expect(await used(s.token)).toMatchObject({ joining: { key: "joining-formal" }, experience: { key: "experience-formal" } });
  });

  it("the school adds its own and selects it", async () => {
    const s = await school();
    const added = await post(s.token, "/templates", { kind: "joining", name: "Our letter", body: "Dear {name},\nWelcome to {school name} as {post}." });
    expect(added.status, JSON.stringify(added.body)).toBe(201);
    const mine = (added.body.data.templates as Template[]).find((t) => t.name === "Our letter")!;
    expect(mine).toMatchObject({ ready: false, selected: false });

    const chosen = await put(s.token, `/templates/${mine.key}/select`);
    expect(chosen.status).toBe(200);
    expect((chosen.body.data.templates as Template[]).filter((t) => t.selected).map((t) => t.key)).toEqual([mine.key, "experience-formal"]);
    expect((await used(s.token)).joining).toMatchObject({ key: mine.key, body: "Dear {name},\nWelcome to {school name} as {post}." });
  });

  it("changes a ready one, and taking the change away brings the ready wording back", async () => {
    const s = await school();
    const original = (await all(s.token))[1].body;
    const changed = await put(s.token, "/templates/joining-short", { name: "Short", body: "Hello {name}" });
    expect(changed.status, JSON.stringify(changed.body)).toBe(200);
    expect((changed.body.data.templates as Template[])[1]).toMatchObject({ key: "joining-short", name: "Short", body: "Hello {name}", ready: true, changed: true });
    const back = await del(s.token, "/templates/joining-short");
    expect((back.body.data.templates as Template[])[1]).toMatchObject({ key: "joining-short", body: original, changed: false });
  });

  it("removes one of its own; a removed one that was selected gives way to the first ready one", async () => {
    const s = await school();
    const mine = ((await post(s.token, "/templates", { kind: "experience", name: "Ours", body: "{name} worked here." })).body.data.templates as Template[]).find((t) => t.name === "Ours")!;
    await put(s.token, `/templates/${mine.key}/select`);
    const left = (await del(s.token, `/templates/${mine.key}`)).body.data.templates as Template[];
    expect(left.map((t) => t.name)).not.toContain("Ours");
    expect(left.find((t) => t.key === "experience-formal")!.selected).toBe(true);
    expect((await del(s.token, `/templates/${mine.key}`)).status).toBe(404);
    expect((await put(s.token, "/templates/nothing/select")).status).toBe(404);
  });

  it("refuses a gap the app cannot fill, a name used twice, nothing written and too many", async () => {
    const s = await school();
    const add = (over: object) => post(s.token, "/templates", { kind: "joining", name: "Ours", body: "Dear {name}", ...over });
    const typo = await add({ body: "Dear {naam}" });
    expect(typo.status).toBe(400);
    expect(typo.body.details[0].message).toContain("{naam}");
    // An experience letter has no salary; a joining letter has no last working day.
    expect((await add({ kind: "experience", body: "{name} {salary}" })).status).toBe(400);
    expect((await add({ body: "{last working day}" })).status).toBe(400);
    expect(paths(await add({ name: " " }))).toContain("name");
    expect(paths(await add({ body: "" }))).toContain("body");
    expect((await add({})).status).toBe(201);
    expect((await add({ name: "ours" })).body.code).toBe("TEMPLATE_NAME_EXISTS");
    expect((await put(s.token, "/templates/joining-short", { name: "OURS", body: "x" })).body.code).toBe("TEMPLATE_NAME_EXISTS");
    for (let n = 2; n <= 10; n++) expect((await add({ name: `Ours ${n}` })).status).toBe(201);
    expect((await add({ name: "One more" })).body.code).toBe("TEMPLATE_LIMIT");
  });
});
