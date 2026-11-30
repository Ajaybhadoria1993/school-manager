import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import ExcelJS from "exceljs";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { addColleague, createSchool } from "../../../test/schools";
import { User } from "../../users/models/User";
import { Guardian } from "../models/Guardian";

/**
 * Parent logins for many students at once (2026-11-30): a username from the parent's name and a random password, one login for all a
 * parent's children, answered once and written to an Excel sheet.
 */

const api = "/api/v1/students";
const academics = "/api/v1/academics";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const post = (token: string, path: string, body: object = {}) => request(app).post(`${api}${path}`).set(auth(token)).send(body);
const signIn = (identifier: string, password: string) => request(app).post("/api/v1/auth/login").send({ identifier, password });

beforeEach(async () => {
  await seedSuperAdmin();
});

/** A school with Class 5 and three students: Asha and her brother Aman (one father), and Bina. */
async function setUp(name = "Sunrise Public School") {
  const s = await createSchool(name);
  await request(app).post(`${academics}/academic-years/initial`).set(auth(s.token)).send({ name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31" });
  const klass = (await request(app).post(`${academics}/classes`).set(auth(s.token)).send({ name: "Class 5", capacity: 40, sectionCount: 0 })).body.data;
  const admit = async (firstName: string, parent: string, mobile: string) => {
    const res = await post(s.token, "", {
      firstName,
      lastName: "Verma",
      gender: "Female",
      dateOfBirth: "2016-05-14",
      address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
      previousSchool: { name: "Little Flower School" },
      classId: klass.id,
      guardians: [{ name: parent, relation: "Father", isPrimary: true, mobile }],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body.data.id as string;
  };
  const mobile = name === "Sunrise Public School" ? "98765" : "91234";
  const asha = await admit("Asha", "Ravi Verma", `${mobile}00001`);
  // The same mobile: the father the school has is picked, as Add student does.
  const father = await Guardian.findOne({ tenantId: s.tenantId, mobile: `${mobile}00001` }).lean();
  const aman = (
    await post(s.token, "", {
      firstName: "Aman",
      lastName: "Verma",
      gender: "Male",
      dateOfBirth: "2017-03-02",
      address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
      previousSchool: { name: "Little Flower School" },
      classId: klass.id,
      guardians: [{ guardianId: father!._id.toString(), name: "Ravi Verma", relation: "Father", isPrimary: true, mobile: `${mobile}00001` }],
    })
  ).body.data.id as string;
  const bina = await admit("Bina", "सुनील राव", `${mobile}00002`);
  return { ...s, asha, aman, bina };
}

describe("making parent logins for many students", () => {
  it("makes one login a parent for everyone who has none, each able to sign in; asked again, nothing is made", async () => {
    const s = await setUp();
    const res = await post(s.token, "/guardians/logins", { all: true });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body.data).toMatchObject({ remaining: 0, alreadyHad: 0, failed: [] });
    const logins = res.body.data.logins as { parent: string; username: string; password: string; students: string }[];
    expect(logins).toHaveLength(2);
    const ravi = logins.find((l) => l.parent === "Ravi Verma")!;
    expect(ravi.username).toMatch(/^ravi\.verma_\d+$/);
    expect(ravi.students).toBe("Asha Verma (Class 5), Aman Verma (Class 5)");
    // A name typed in Hindi still gets a username.
    expect(logins.find((l) => l.parent === "सुनील राव")!.username).toMatch(/^parent_\d+$/);
    expect(new Set(logins.map((l) => l.password)).size).toBe(2);
    for (const login of logins) {
      const signed = await signIn(login.username, login.password);
      expect(signed.status, JSON.stringify(signed.body)).toBe(200);
      expect(signed.body.data.user.role).toBe("parent");
    }
    // Only a hash is kept.
    expect(JSON.stringify(await User.find({ role: "parent" }).lean())).not.toContain(ravi.password);

    const again = await post(s.token, "/guardians/logins", { all: true });
    expect(again.body.data).toMatchObject({ logins: [], remaining: 0, alreadyHad: 2 });
  });

  it("makes them for the students chosen only", async () => {
    const s = await setUp();
    const res = await post(s.token, "/guardians/logins", { studentIds: [s.aman] });
    expect(res.body.data.logins.map((l: { parent: string }) => l.parent)).toEqual(["Ravi Verma"]);
    expect(await User.countDocuments({ role: "parent" })).toBe(1);
    // His sister's parent has one now.
    const sister = await post(s.token, "/guardians/logins", { studentIds: [s.asha, s.bina] });
    expect(sister.body.data).toMatchObject({ alreadyHad: 1 });
    expect(sister.body.data.logins).toHaveLength(1);
  });

  it("never reaches another school's students, and is not for someone who may not admit", async () => {
    const s = await setUp();
    const other = await setUp("Moonlight School");
    const res = await post(s.token, "/guardians/logins", { studentIds: [other.asha] });
    expect(res.body.data.logins).toEqual([]);
    expect(await User.countDocuments({ role: "parent" })).toBe(0);
    const teacher = await addColleague(s.tenantId, "teacher");
    expect((await post(teacher, "/guardians/logins", { all: true })).status).toBe(403);
    expect((await post(teacher, "/guardians/logins/sheet", { logins: [] })).status).toBe(403);
  });

  it("refuses neither or both ways of choosing", async () => {
    const s = await setUp();
    for (const body of [{}, { all: true, studentIds: [s.asha] }, { studentIds: [] }]) {
      expect((await post(s.token, "/guardians/logins", body)).status).toBe(400);
    }
  });

  it("writes the logins to an Excel sheet, every value as text", async () => {
    const s = await setUp();
    const made = (await post(s.token, "/guardians/logins", { all: true })).body.data.logins;
    const res = await post(s.token, "/guardians/logins/sheet", { logins: made })
      .buffer(true)
      .parse((response, done) => {
        const parts: Buffer[] = [];
        response.on("data", (part: Buffer) => parts.push(part));
        response.on("end", () => done(null, Buffer.concat(parts)));
      });
    expect(res.status).toBe(200);
    expect(res.headers["content-disposition"]).toContain("parent-logins.xlsx");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.body as unknown as ArrayBuffer);
    const sheet = workbook.getWorksheet("Parent logins")!;
    expect((sheet.getRow(1).values as unknown[]).slice(1)).toEqual(["Student(s)", "Parent", "Mobile", "Username", "Password", "Sign in at"]);
    expect(sheet.rowCount).toBe(3);
    const passwords = [sheet.getCell("E2").value, sheet.getCell("E3").value];
    expect(passwords.sort()).toEqual(made.map((l: { password: string }) => l.password).sort());
    expect(sheet.getCell("E2").numFmt).toBe("@");
  });
});
