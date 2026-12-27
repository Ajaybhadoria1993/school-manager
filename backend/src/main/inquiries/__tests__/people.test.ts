import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { addColleague } from "../../../test/schools";
import { auth } from "../../../test/timetable";

/**
 * Inquiries of people who are not families (2026-12-08, the owner: "teacher jitne aate h unka data, resume ... same for others"): a teacher or a
 * staff member who came looking for work, or anyone who came for something else. The desk keeps the name, the mobile number and what they came for,
 * with a resume if they left one, so the school can call them later.
 */
const api = "/api/v1/inquiries/people";
const PDF = Buffer.from("%PDF-1.7 a resume");
const teacher = { kind: "teacher", name: "Kavita Rao", mobile: "9876500011", wants: "Mathematics" };

let school: Awaited<ReturnType<typeof classroomSchool>>;
let desk: string;

const post = (token: string, path: string, body: object) => request(app).post(`${api}${path}`).set(auth(token)).send(body);
const put = (token: string, path: string, body: object) => request(app).put(`${api}${path}`).set(auth(token)).send(body);
const get = (token: string, path = "") => request(app).get(`${api}${path}`).set(auth(token));
const add = async (body: object = teacher) => (await post(desk, "", body)).body.data as { id: string };

beforeEach(async () => {
  await seedSuperAdmin();
  school = await classroomSchool();
  desk = await addColleague(school.tenantId, "receptionist");
});

describe("a teacher, a staff member or anyone else who came", () => {
  it("is kept with the name, the mobile number and what they came for, and listed under their own tab", async () => {
    const made = await post(desk, "", { ...teacher, email: "Kavita@Mail.com", notes: "Can join in April" });
    expect(made.status).toBe(201);
    expect(made.body.data).toMatchObject({ kind: "teacher", name: "Kavita Rao", mobile: "9876500011", email: "kavita@mail.com", wants: "Mathematics", notes: "Can join in April", resume: null });
    await add({ kind: "staff", name: "Ramesh Lal", mobile: "9876500012", wants: "Driver" });
    await add({ kind: "other", name: "Suresh Jain", mobile: "9876500013", wants: "Selling books" });

    const teachers = (await get(desk, "?kind=teacher")).body.data;
    expect(teachers.items.map((p: { name: string }) => p.name)).toEqual(["Kavita Rao"]);
    expect(teachers.counts).toEqual({ student: 0, teacher: 1, staff: 1, other: 1 });
    expect((await get(desk, "?kind=other")).body.data.items[0]).toMatchObject({ name: "Suresh Jain", wants: "Selling books", createdBy: expect.any(String) });
    // The families' list says how many people of each kind there are too, so every tab has its number with one request.
    expect((await request(app).get("/api/v1/inquiries").set(auth(desk))).body.data.counts.kinds).toEqual({ student: 0, teacher: 1, staff: 1, other: 1 });
  });

  it("needs a name, a right mobile number and the kind; nothing else is asked", async () => {
    const res = await post(desk, "", { kind: "teacher", name: " ", mobile: "12345" });
    expect(res.status).toBe(400);
    expect(res.body.details.map((d: { path: string }) => d.path).sort()).toEqual(["mobile", "name"]);
    expect((await post(desk, "", { kind: "parent", name: "A", mobile: "9876500011" })).status).toBe(400);
    expect((await post(desk, "", { kind: "other", name: "Only a name", mobile: "9876500014" })).status).toBe(201);
  });

  it("is found by the name, the mobile number or what they came for", async () => {
    await add();
    await add({ kind: "teacher", name: "Anil Kumar", mobile: "9876500021", wants: "Science" });
    const names = async (q: string) => (await get(desk, `?kind=teacher&search=${encodeURIComponent(q)}`)).body.data.items.map((p: { name: string }) => p.name);
    expect(await names("kavita")).toEqual(["Kavita Rao"]);
    expect(await names("500021")).toEqual(["Anil Kumar"]);
    expect(await names("science")).toEqual(["Anil Kumar"]);
  });

  it("can be changed: a box left empty is taken away", async () => {
    const made = await add();
    const res = await put(desk, `/${made.id}`, { wants: "", notes: "Called back" });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ wants: null, notes: "Called back", name: "Kavita Rao" });
    expect((await put(desk, `/${made.id}`, { mobile: "123" })).status).toBe(400);
  });
});

describe("the days they came on", () => {
  const day = (n: number) => new Date(Date.now() + n * 86_400_000 + 5.5 * 3_600_000).toISOString().slice(0, 10);
  it("lists only who came on those days, and needs both days in order", async () => {
    await add();
    const of = async (from: string, to: string) => (await get(desk, `?kind=teacher&from=${from}&to=${to}`)).body.data.total;
    expect(await of(day(0), day(0))).toBe(1);
    expect(await of(day(-7), day(-1))).toBe(0);
    expect((await get(desk, `?kind=teacher&from=${day(0)}`)).status).toBe(400);
    expect((await get(desk, `?kind=teacher&from=${day(0)}&to=${day(-1)}`)).status).toBe(400);
  });
});

describe("the resume (optional)", () => {
  it("opens by a link for the phone app, for this school's desk only", async () => {
    const made = await add();
    const share = (token: string) => request(app).post(`${api}/${made.id}/resume/share`).set(auth(token)).send({});
    expect((await share(desk)).body.code).toBe("RESUME_NOT_FOUND");
    await request(app).put(`${api}/${made.id}/resume`).set(auth(desk)).attach("resume", PDF, "kavita cv.pdf");
    const link = await share(desk);
    expect(link.status).toBe(200);
    const opened = await request(app).get(new URL(link.body.data.url).pathname);
    expect(opened.status).toBe(200);
    expect(opened.headers["content-type"]).toContain("application/pdf");
    expect((await share(await addColleague(school.tenantId, "accountant"))).status).toBe(403);
    expect((await share((await classroomSchool("Moonrise Public School", "moon.")).token)).status).toBe(404);
  });

  it("a PDF or Word file is kept, shown on the row and downloaded as it was; another file is refused; it can be taken away", async () => {
    const made = await add();
    const up = await request(app).put(`${api}/${made.id}/resume`).set(auth(desk)).attach("resume", PDF, "kavita cv.pdf");
    expect(up.status).toBe(200);
    expect(up.body.data.resume).toMatchObject({ name: "kavita cv.pdf", size: PDF.length });
    expect((await get(desk, "?kind=teacher")).body.data.items[0].resume).toMatchObject({ name: "kavita cv.pdf" });

    const file = await get(school.token, `/${made.id}/resume/file`).buffer(true).parse((res, done) => {
      const parts: Buffer[] = [];
      res.on("data", (c: Buffer) => parts.push(c));
      res.on("end", () => done(null, Buffer.concat(parts)));
    });
    expect(file.status).toBe(200);
    expect(file.headers["content-type"]).toContain("application/pdf");
    expect(Buffer.compare(file.body as Buffer, PDF)).toBe(0);

    const png = await request(app).put(`${api}/${made.id}/resume`).set(auth(desk)).attach("resume", Buffer.from([0x89, 0x50, 0x4e, 0x47]), "photo.png");
    expect(png.status).toBe(400);
    expect(png.body.code).toBe("RESUME_NOT_DOCUMENT");

    // A resume given is locked (docs/requests.md): taken away once the school admin accepts the desk's request.
    expect((await request(app).delete(`${api}/${made.id}/resume`).set(auth(desk))).body.code).toBe("CHANGE_NEEDS_REQUEST");
    const asked = await request(app).post("/api/v1/requests").set(auth(desk)).send({ kind: "inquiry_resume", targetId: made.id, part: "resume", reason: "Wrong person's resume" });
    await request(app).post(`/api/v1/requests/${asked.body.data.id}/decide`).set(auth(school.token)).send({ approve: true });
    const gone = await request(app).delete(`${api}/${made.id}/resume`).set(auth(desk));
    expect(gone.status).toBe(200);
    expect(gone.body.data.resume).toBeNull();
    expect((await get(desk, `/${made.id}/resume/file`)).status).toBe(404);
  });
});

describe("who may use them", () => {
  it("the school admin reads them, and since 2026-12-26 also adds one, changes it and gives a resume, like the families' inquiries", async () => {
    const made = await add();
    expect((await get(school.token, "?kind=teacher")).body.data.items).toHaveLength(1);
    expect((await post(school.token, "", { ...teacher, mobile: "9876500077" })).status).toBe(201);
    expect((await put(school.token, `/${made.id}`, { notes: "Met the principal" })).status).toBe(200);
    expect((await request(app).put(`${api}/${made.id}/resume`).set(auth(school.token)).attach("resume", PDF, "cv.pdf")).status).toBe(200);
    expect((await get(desk, "?kind=teacher")).body.data.items).toHaveLength(2);
  });

  it("someone without the inquiries permission gets 403, and an unknown one is 404", async () => {
    const accountant = await addColleague(school.tenantId, "accountant");
    expect((await get(accountant, "?kind=teacher")).status).toBe(403);
    expect((await put(desk, "/6b0000000000000000000000", { notes: "x" })).status).toBe(404);
    expect((await get(desk, "/6b0000000000000000000000/resume/file")).status).toBe(404);
  });
});
