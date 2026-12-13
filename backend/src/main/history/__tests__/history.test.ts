import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { admit } from "../../../test/classroom";
import { parentOf } from "../../../test/parents";
import { addColleague } from "../../../test/schools";
import { addClass, auth, timetableSchool } from "../../../test/timetable";
import { User } from "../../users/models/User";
import { HistoryService, fieldsOf, plainWords, readable, recordIdsOf } from "../services/history.service";

/**
 * "Kis role ke kisne kya change kiya, time date naam role ke saath, taaki pata chale reception ne change kiya ya admin ne" (2026-12-08):
 * every save is kept, and the History panel of each page reads it.
 */

const api = "/api/v1";
const FATHER = { name: "Amit Jain", relation: "Father", isPrimary: true, mobile: "9876511111" };

interface Item {
  by: { name: string; role: string; roleLabel: string | null };
  area: string;
  areaLabel: string;
  did: string;
  detail: string | null;
  fields: { key: string; value: string | null }[];
  changes: { model: string; key: string; from: string | null; to: string | null }[];
  at: string;
}

async function history(token: string, query = "") {
  await HistoryService.idle();
  return request(app).get(`${api}/history${query}`).set(auth(token));
}

async function setUp() {
  const s = await timetableSchool();
  const cls = await addClass(s.token, "Class 5");
  const desk = await addColleague(s.tenantId, "receptionist");
  await User.updateOne({ role: "receptionist", tenantId: s.tenantId }, { $set: { name: "Pooja Desk" } });
  // The receptionist admits; the admin changes the student afterwards.
  const added = await admit(desk, cls.id, null, "Neha", "Jain", FATHER);
  expect(added.status, JSON.stringify(added.body)).toBe(201);
  const studentId = added.body.data.id as string;
  const changed = await request(app).patch(`${api}/students/${studentId}`).set(auth(s.token)).send({ firstName: "Nehal" });
  expect(changed.status, JSON.stringify(changed.body)).toBe(200);
  return { s, desk, studentId, classId: cls.id, guardianId: added.body.data.guardians[0].id as string };
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("history: every save is kept with who, their role and when", () => {
  it("a student's history names the receptionist who admitted and the admin who changed, newest first", async () => {
    const { s, studentId } = await setUp();
    const res = await history(s.token, `?record=${studentId}`);
    expect(res.status).toBe(200);
    const items = res.body.data.items as Item[];
    expect(items.map((i) => [i.by.name, i.by.role, i.did])).toEqual([
      ["Asha Verma", "school_admin", "changed a student's details"],
      ["Pooja Desk", "receptionist", "admitted a student"],
    ]);
    expect(items[0].fields).toContainEqual({ key: "firstName", value: "Nehal" });
    expect(items[1].detail).toBe("Neha Jain");
    expect(items.every((i) => i.areaLabel === "Students" && !Number.isNaN(Date.parse(i.at)))).toBe(true);
  });

  it("a page's modules filter the list; reads and refused saves are not kept", async () => {
    const { s, studentId } = await setUp();
    await request(app).get(`${api}/students/${studentId}`).set(auth(s.token));
    const refused = await request(app).patch(`${api}/students/${studentId}`).set(auth(s.token)).send({ firstName: "" });
    expect(refused.status).toBe(400);

    const students = (await history(s.token, "?areas=students")).body.data.items as Item[];
    expect(students).toHaveLength(2);
    const classes = (await history(s.token, "?areas=academics")).body.data.items as Item[];
    // The school's first year (made by the test school) and Class 5: both Classes & sections, no student line among them.
    expect(classes.map((i) => i.did)).toEqual(["changed the classes and sections", "saved academic years › initial"]);
    expect(classes.every((i) => i.area === "academics")).toBe(true);
    const all = (await history(s.token)).body.data;
    expect(all.items.length).toBeGreaterThanOrEqual(3);
  });

  it("pages: limit and before give the next page without repeats", async () => {
    const { s } = await setUp();
    const first = (await history(s.token, "?limit=2")).body.data;
    expect(first.items).toHaveLength(2);
    expect(first.hasMore).toBe(true);
    const last = first.items[1].id as string;
    const next = (await history(s.token, `?limit=2&before=${last}`)).body.data;
    expect(next.items.map((i: { id: string }) => i.id)).not.toContain(last);
    expect(next.items.length).toBeGreaterThan(0);
  });

  it("the school admin, the principal and the receptionist (her default, 2026-12-08) may read it; a teacher may not", async () => {
    const { s, desk } = await setUp();
    expect((await history(desk)).status).toBe(200);
    expect((await history(await addColleague(s.tenantId, "teacher"))).status).toBe(403);
    expect((await history(await addColleague(s.tenantId, "principal"))).status).toBe(200);
  });

  it("a bad query is refused", async () => {
    const { s } = await setUp();
    expect((await history(s.token, "?record=nope")).status).toBe(400);
  });
});

describe("history: before and after (2026-12-08, owner: pehle kya tha, ab kya hai)", () => {
  it("a changed field reads as it was and as it became", async () => {
    const { s, studentId } = await setUp();
    const [edit, admitted] = (await history(s.token, `?record=${studentId}`)).body.data.items as Item[];
    expect(edit.changes).toContainEqual({ model: "Student", key: "firstName", from: "Neha", to: "Nehal" });
    // Nothing that did not change, and no machinery (times, lower-cased copies).
    expect(edit.changes.map((c) => c.key)).not.toContain("updatedAt");
    expect(edit.changes.every((c) => !c.key.endsWith("Key"))).toBe(true);
    // A new record has no "before": what was sent is in its fields.
    expect(admitted.changes).toEqual([]);
    expect(admitted.fields).toContainEqual({ key: "firstName", value: "Neha" });
  });

  it("a day reads as a day, a moment and a time of day with AM / PM (2026-12-12: 12-hour times everywhere)", () => {
    const none = new Map<string, string>();
    expect(readable("2018-05-14T00:00:00.000Z", none)).toBe("2018-05-14");
    expect(readable("2026-12-12T08:00:00.000Z", none)).toMatch(/12 Dec 2026.*1:30\s?pm/i);
    expect(readable("13:00", none)).toBe("1:00 PM");
    expect(readable("Room 12", none)).toBe("Room 12");
  });

  it("a student moved to another class names both classes, not their ids", async () => {
    const { s, studentId } = await setUp();
    const six = await addClass(s.token, "Class 6");
    const moved = await request(app).patch(`${api}/students/${studentId}/enrolment`).set(auth(s.token)).send({ classId: six.id, sectionId: null });
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
    const [move] = (await history(s.token, `?record=${studentId}`)).body.data.items as Item[];
    expect(move.did).toBe("moved a student to another class");
    expect(move.changes).toContainEqual({ model: "Enrolment", key: "classId", from: "Class 5", to: "Class 6" });
  });

  it("a parent's leave from the app is kept with the parent's name and role", async () => {
    const { s, studentId, guardianId } = await setUp();
    const parent = await parentOf(guardianId);
    const leave = await request(app).post(`${api}/parent/children/${studentId}/leaves`).set(auth(parent.token)).send({ fromDate: "2026-12-14", reason: "Fever" });
    expect(leave.status, JSON.stringify(leave.body)).toBe(201);
    const [line] = (await history(s.token, `?record=${studentId}`)).body.data.items as Item[];
    expect(line.by).toMatchObject({ name: "Amit Jain", role: "parent" });
    expect(line.areaLabel).toBe("Parent app");
    expect(line.fields).toContainEqual({ key: "reason", value: "Fever" });
  });
});

describe("history: what is kept of a save", () => {
  it("never a password, a code or a file; a personal number only as (hidden); ids are the records, not values", () => {
    const fields = fieldsOf({
      name: "Ravi",
      password: "Secret@123",
      otp: "1234",
      photo: "data:image/png;base64,AAAA",
      aadhaarNumber: "123412341234",
      classId: "64b7f0c2a1b2c3d4e5f60718",
      address: { city: "Bhopal", pincode: "462001" },
      isActive: false,
      notes: "",
    });
    expect(fields).toEqual([
      { key: "name", value: "Ravi" },
      { key: "aadhaarNumber", value: "(hidden)" },
      { key: "address › city", value: "Bhopal" },
      { key: "address › pincode", value: "462001" },
      { key: "isActive", value: "No" },
      { key: "notes", value: null },
    ]);
  });

  it("the records touched: ids in the address, the new record, and ids named in the body", () => {
    const a = "64b7f0c2a1b2c3d4e5f60718";
    const b = "64b7f0c2a1b2c3d4e5f60719";
    const c = "64b7f0c2a1b2c3d4e5f6071a";
    expect(recordIdsOf(`/fees/students/${a}/payments`, { studentIds: [b] }, { id: c }).sort()).toEqual([a, b, c].sort());
  });

  it("a save no rule names reads in plain words", () => {
    expect(plainWords("POST", "/timetable/special-days")).toBe("saved special days");
    expect(plainWords("DELETE", "/transport/routes/64b7f0c2a1b2c3d4e5f60718")).toBe("removed routes");
    expect(plainWords("PUT", "/profile")).toBe("changed in Own profile");
  });
});
