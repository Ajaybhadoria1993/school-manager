import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { LOGIN_PASSWORD, classroomSchool, signInAs } from "../../../test/classroom";
import { postStaff } from "../../../test/logins";
import { auth } from "../../../test/timetable";
import { ALL_TENANTS } from "../../tenants/plugins/tenantScope";
import { StudentPickup } from "../models/StudentPickup";

/**
 * The student pickup (dismissal) screen: the person at the gate (a peon, with "pickup.view" and "pickup.release") sees the running year's
 * students and records who collected each one, with an optional photo; the school's admin reads the register and, since 2026-12-27 (the
 * owner: "admin side bhi rakho"), records pickups too. A student is released once a day. (QA 2026-12-02: the module had no tests.)
 */

const api = "/api/v1/student-pickup";
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000000020001e221bc330000000049454e44ae426082", "hex");

async function setUp(name = "Sunrise Public School", prefix = "sun.") {
  const s = await classroomSchool(name, prefix);
  const made = await postStaff(s.token, { name: "Hari Lal", role: "peon", login: { username: `${prefix}gate`, password: LOGIN_PASSWORD } });
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  return { ...s, gate: await signInAs(`${prefix}gate@mail.test`) };
}
type Gate = Awaited<ReturnType<typeof setUp>>;

const PARENT = { pickedUpByName: "Ravi Verma", relation: "Father", mobile: "9876500011" };
const release = (token: string, studentId: string, body: Record<string, unknown> = PARENT) => request(app).post(`${api}/students/${studentId}/release`).set(auth(token)).send(body);
const register = (token: string, query: Record<string, string> = {}) => request(app).get(`${api}/register`).query(query).set(auth(token));
const list = (token: string, query: Record<string, string> = {}) => request(app).get(`${api}/students`).query(query).set(auth(token));

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("who may use the pickup screen", () => {
  it("the person at the gate lists students and releases them; the admin does both and reads the register; teachers and parents nothing", async () => {
    const s = await setUp();
    expect((await list(s.gate)).status).toBe(200);
    expect((await release(s.gate, s.asha.id)).status).toBe(201);
    expect((await register(s.gate)).status).toBe(403);

    expect((await register(s.tokens.admin)).status).toBe(200);
    expect((await list(s.tokens.admin)).status).toBe(200);
    expect((await release(s.tokens.admin, s.kabir.id)).status).toBe(201);

    for (const token of [s.tokens.meena, s.tokens.ravi]) {
      expect((await list(token)).status).toBe(403);
      expect((await release(token, s.kabir.id)).status).toBe(403);
      expect((await register(token)).status).toBe(403);
    }
    expect((await request(app).get(`${api}/students`)).status).toBe(401);
  });
});

describe("releasing a student", () => {
  it("is recorded with who, when and by whom; the list and the register show it", async () => {
    const s = await setUp();
    const res = await release(s.gate, s.asha.id, { ...PARENT, note: "Came by car" });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data).toMatchObject({ studentName: "Asha Verma", pickedUpByName: "Ravi Verma", relation: "Father", mobile: "9876500011", note: "Came by car", releasedByName: "Hari Lal", hasPhoto: false });

    const students = (await list(s.gate)).body.data.items as { name: string; pickup: { pickedUp: boolean; pickedUpByName: string | null } }[];
    expect(students.find((x) => x.name === "Asha Verma")?.pickup).toMatchObject({ pickedUp: true, pickedUpByName: "Ravi Verma" });
    expect(students.find((x) => x.name === "Kabir Rao")?.pickup.pickedUp).toBe(false);
    const rows = (await register(s.tokens.admin)).body.data;
    expect(rows.total).toBe(1);
    expect(rows.items[0].studentName).toBe("Asha Verma");
  });

  it("works once a day for a student, also when two people tap at once", async () => {
    const s = await setUp();
    const both = await Promise.all([release(s.gate, s.kabir.id), release(s.gate, s.kabir.id)]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(both.find((r) => r.status === 409)?.body.code).toBe("PICKUP_ALREADY_RECORDED");
    expect(await StudentPickup.countDocuments({ studentId: s.kabir.id }).setOptions(ALL_TENANTS)).toBe(1);
  });

  it("refuses a bad name, relation, mobile or note, and angle brackets anywhere", async () => {
    const s = await setUp();
    const refused = async (over: Record<string, unknown>, why: string) => {
      const res = await release(s.gate, s.asha.id, { ...PARENT, ...over });
      expect(res.status, why).toBe(400);
    };
    await refused({ pickedUpByName: "R" }, "one letter name");
    await refused({ pickedUpByName: "A".repeat(81) }, "81 characters");
    await refused({ relation: "" }, "no relation");
    await refused({ mobile: "12345" }, "short mobile");
    await refused({ mobile: 9876500011 }, "mobile as a number");
    await refused({ note: "x".repeat(201) }, "long note");
    await refused({ pickedUpByName: "<script>alert(1)</script>" }, "script in the name");
    await refused({ relation: "<b>Father</b>" }, "html in the relation");
    await refused({ note: "<img src=x onerror=alert(1)>" }, "html in the note");
    await refused({ pickedUpByName: { $ne: 1 } }, "an object as the name");
    expect(await StudentPickup.countDocuments().setOptions(ALL_TENANTS)).toBe(0);
  });

  it("is only for an active student of the running year: unknown, other school's and left students are 404, before the body is looked at", async () => {
    const s = await setUp();
    const other = await setUp("Moonrise Public School", "moon.");
    expect((await release(s.gate, "000000000000000000000001", { nonsense: true })).status).toBe(404);
    expect((await release(s.gate, other.asha.id)).status).toBe(404);
    expect((await release(s.gate, "not-an-id")).status).toBe(400);
    const left = await request(app).post("/api/v1/students/deactivate").set(auth(s.tokens.admin)).send({ ids: [s.mira.id], reason: "Left the school" });
    expect(left.status, JSON.stringify(left.body)).toBe(200);
    expect((await release(s.gate, s.mira.id)).status).toBe(404);
    expect(await StudentPickup.countDocuments().setOptions(ALL_TENANTS)).toBe(0);
  });
});

describe("the photo of the person collecting", () => {
  const withPhoto = (s: Gate, studentId: string, bytes: Buffer, filename = "pick.png", contentType = "image/png") =>
    request(app).post(`${api}/students/${studentId}/release`).set(auth(s.gate)).field("pickedUpByName", "Ravi Verma").field("relation", "Father").attach("photo", bytes, { filename, contentType });

  it("is kept, shown to the admin and to the one who records pickups as the picture it is, and to nobody of another school", async () => {
    const s = await setUp();
    const other = await setUp("Moonrise Public School", "moon.");
    const res = await withPhoto(s, s.asha.id, PNG);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.hasPhoto).toBe(true);
    expect(JSON.stringify((await register(s.tokens.admin)).body)).not.toMatch(/iVBOR|"photo"/);

    const photo = await request(app).get(`${api}/register/${res.body.data.id}/photo`).set(auth(s.tokens.admin)).buffer(true).parse((r, cb) => {
      const parts: Buffer[] = [];
      r.on("data", (c: Buffer) => parts.push(c));
      r.on("end", () => cb(null, Buffer.concat(parts)));
    });
    expect(photo.status).toBe(200);
    expect(photo.headers["content-type"]).toBe("image/png");
    expect(photo.headers["cache-control"]).toMatch(/no-store/);
    expect(Buffer.compare(photo.body as Buffer, PNG)).toBe(0);
    expect((await request(app).get(`${api}/register/${res.body.data.id}/photo`).set(auth(other.tokens.admin))).status).toBe(404);
    // The one who records pickups opens it from the list's Preview (2026-12-27); a teacher does not.
    expect((await request(app).get(`${api}/register/${res.body.data.id}/photo`).set(auth(s.gate))).status).toBe(200);
    expect((await request(app).get(`${api}/register/${res.body.data.id}/photo`).set(auth(s.tokens.meena))).status).toBe(403);
  });

  it("must be a real PNG, JPG or WebP picture of 300 KB at most", async () => {
    const s = await setUp();
    for (const [what, bytes, type, name] of [
      ["html named png", Buffer.from("<html><script>alert(1)</script></html>"), "image/png", "a.png"],
      ["svg", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), "image/svg+xml", "a.svg"],
      ["a program named jpg", Buffer.from("MZ\x90\x00\x03\x00\x00\x00"), "image/jpeg", "a.jpg"],
    ] as const) {
      const res = await withPhoto(s, s.asha.id, bytes, name, type);
      expect(res.status, what).toBe(400);
      expect(res.body.code, what).toBe("PICKUP_PHOTO_TYPE");
    }
    const big = await withPhoto(s, s.asha.id, Buffer.concat([PNG, Buffer.alloc(400 * 1024)]));
    expect(big.status).toBe(400);
    expect(big.body.code).toBe("PICKUP_PHOTO_TOO_BIG");
    expect(await StudentPickup.countDocuments().setOptions(ALL_TENANTS)).toBe(0);
    expect((await withPhoto(s, s.asha.id, PNG, "../../x.php")).status).toBe(201);
  });
});

describe("the register", () => {
  it("is for one day, searchable, and does not show another school's entries", async () => {
    const s = await setUp();
    const other = await setUp("Moonrise Public School", "moon.");
    await release(s.gate, s.asha.id);
    await release(other.gate, other.kabir.id, { ...PARENT, pickedUpByName: "Other Parent" });
    expect((await register(s.tokens.admin)).body.data.total).toBe(1);
    expect((await register(s.tokens.admin, { q: "asha" })).body.data.total).toBe(1);
    expect((await register(s.tokens.admin, { q: "Other Parent" })).body.data.total).toBe(0);
    expect((await register(s.tokens.admin, { date: "2020-01-01" })).body.data.total).toBe(0);
    expect((await register(other.tokens.admin)).body.data.items[0].pickedUpByName).toBe("Other Parent");
  });

  it("refuses a day that does not exist, a page that cannot be, and an id that is not one", async () => {
    const s = await setUp();
    const bad: Record<string, string>[] = [{ date: "2026-13-45" }, { date: "0000-00-00" }, { date: "2026-02-30" }, { page: "0" }, { limit: "1000" }, { classId: "zzz" }, { sectionId: "zzz" }];
    for (const query of bad) {
      expect((await register(s.tokens.admin, query)).status, JSON.stringify(query)).toBe(400);
    }
    expect((await register(s.tokens.admin, { q: "(a+)+$" })).status).toBe(200);
    expect((await request(app).get(`${api}/register`).query({ q: { $ne: "x" } }).set(auth(s.tokens.admin))).status).toBeLessThan(500);
    expect((await request(app).get(`${api}/register/zzz/photo`).set(auth(s.tokens.admin))).status).toBe(400);
  });
});
