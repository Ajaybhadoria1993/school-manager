import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { createSchool } from "../../../test/schools";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Section } from "../../academics/models/Section";
import { Enrolment } from "../models/Enrolment";
import { EnrolmentChange } from "../models/EnrolmentChange";

/**
 * A section that has students is not simply deleted (2026-11-30): its students move to another section of the class, and only then is it
 * removed. Roll numbers stay unique, the seats grow to hold everyone, and each move is in the student's history.
 */

const academics = "/api/v1/academics";
const as = (token: string) => ({ Authorization: `Bearer ${token}` });
const YEAR = { name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31" };

beforeEach(async () => {
  await seedSuperAdmin();
});

let mobile = 9100000000;

async function setUp(name = "Sunrise Public School") {
  const s = await createSchool(name);
  await request(app).post(`${academics}/academic-years/initial`).set(as(s.token)).send(YEAR);
  const klass = (await request(app).post(`${academics}/classes`).set(as(s.token)).send({ name: "Class 4", capacity: 80, sectionCount: 0 })).body.data;
  const section = async (name: string, capacity: number, room: string) =>
    (await request(app).post(`${academics}/classes/${klass.id}/sections`).set(as(s.token)).send({ name, capacity, room })).body.data.id as string;
  const a = await section("A", 2, "1");
  const b = await section("B", 40, "2");
  return { ...s, classId: klass.id as string, a, b };
}
type School = Awaited<ReturnType<typeof setUp>>;

/** A student in a section, with the roll number given. */
async function admit(s: School, sectionId: string, firstName: string, rollNumber: number) {
  mobile += 1;
  const res = await request(app)
    .post("/api/v1/students")
    .set(as(s.token))
    .send({
      firstName,
      lastName: "Verma",
      gender: "Female",
      dateOfBirth: "2018-05-14",
      address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
      previousSchool: { name: "Little Flower School" },
      classId: s.classId,
      sectionId,
      guardians: [{ name: "Ravi Verma", relation: "Father", isPrimary: true, mobile: String(mobile) }],
    });
  expect(res.status).toBe(201);
  await Enrolment.updateOne({ tenantId: s.tenantId, studentId: res.body.data.id }, { $set: { rollNumber } });
  return res.body.data.id as string;
}

const remove = (s: School, id: string, moveTo?: string) => request(app).delete(`${academics}/sections/${id}${moveTo ? `?moveTo=${moveTo}` : ""}`).set(as(s.token));
const placesIn = async (s: School, sectionId: string) =>
  (await Enrolment.find({ tenantId: s.tenantId, sectionId }).sort({ rollNumber: 1 }).lean()).map((e) => [e.studentId.toString(), e.rollNumber]);
const seats = async (s: School, id: string) => (await Section.findOne({ _id: id, tenantId: s.tenantId }).lean())?.capacity;

describe("removing a section that has students", () => {
  it("is refused without saying where they go, with how many there are; nothing changes", async () => {
    const s = await setUp();
    await admit(s, s.b, "Bina", 1);
    const res = await remove(s, s.b);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("SECTION_HAS_STUDENTS");
    expect(res.body.details).toEqual([{ path: "moveTo", message: "Choose the section they move to", enrolled: 1 }]);
    expect(await Section.countDocuments({ tenantId: s.tenantId })).toBe(2);
  });

  it("moves them to the section named, then removes it: B's students are all in A", async () => {
    const s = await setUp();
    const asha = await admit(s, s.a, "Asha", 1);
    const bina = await admit(s, s.b, "Bina", 1); // the same roll number as Asha
    const charu = await admit(s, s.b, "Charu", 7);

    const res = await remove(s, s.b, s.a);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ moved: 2 });
    expect(await Section.exists({ _id: s.b, tenantId: s.tenantId })).toBeNull();
    // Charu keeps 7 (free in A); Bina's 1 is taken, so she is numbered after the highest.
    expect(await placesIn(s, s.a)).toEqual([
      [asha, 1],
      [charu, 7],
      [bina, 8],
    ]);
    // A had 2 seats for 3 students now: it grows, and the class has what its section has.
    expect(await seats(s, s.a)).toBe(3);
    expect((await SchoolClass.findOne({ _id: s.classId, tenantId: s.tenantId }).lean())?.capacity).toBe(3);

    const history = await EnrolmentChange.find({ tenantId: s.tenantId }).sort({ studentId: 1 }).lean();
    expect(history.map((h) => [h.kind, h.from?.sectionName, h.to?.sectionName, h.reason])).toEqual([
      ["moved", "B", "A", "Section B removed"],
      ["moved", "B", "A", "Section B removed"],
    ]);
  });

  it("takes along a student who left, without a history entry, so they are not left in a section that is gone", async () => {
    const s = await setUp();
    const gone = await admit(s, s.b, "Gauri", 3);
    await Enrolment.updateOne({ tenantId: s.tenantId, studentId: gone }, { $set: { status: "inactive" } });
    const res = await remove(s, s.b, s.a);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ moved: 0 });
    expect(await placesIn(s, s.a)).toEqual([[gone, 3]]);
    expect(await EnrolmentChange.countDocuments({ tenantId: s.tenantId })).toBe(0);
    expect(await seats(s, s.a)).toBe(2);
  });

  it("refuses itself, or a section of another school, as the place to go; nothing changes", async () => {
    const s = await setUp();
    const other = await setUp("Moonlight School");
    await admit(s, s.b, "Bina", 1);
    for (const target of [s.b, other.a]) {
      const res = await remove(s, s.b, target);
      expect(res.status).toBe(400);
      expect(res.body.code).toBe("SECTION_TARGET_INVALID");
    }
    expect(await Enrolment.countDocuments({ tenantId: s.tenantId, sectionId: s.b })).toBe(1);
    expect(await Section.countDocuments({ tenantId: s.tenantId })).toBe(2);
  });

  it("an empty section is simply removed", async () => {
    const s = await setUp();
    const res = await remove(s, s.b);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ moved: 0 });
  });
});

const lower = (s: School, id: string, body: object) => request(app).patch(`${academics}/sections/${id}`).set(as(s.token)).send(body);

describe("lowering a section's seats below its students", () => {
  /** A (3 seats) holds Asha, Bina and Charu; B holds nobody. */
  async function crowded() {
    const s = await setUp();
    await lower(s, s.a, { capacity: 3 });
    const asha = await admit(s, s.a, "Asha", 1);
    const bina = await admit(s, s.a, "Bina", 2);
    const charu = await admit(s, s.a, "Charu", 3);
    return { ...s, asha, bina, charu };
  }

  it("lists who studies in the section, by roll number", async () => {
    const s = await crowded();
    const res = await request(app).get(`${academics}/sections/${s.a}/students`).set(as(s.token));
    expect(res.status).toBe(200);
    expect(res.body.data.map((x: { id: string; name: string; rollNumber: number }) => [x.id, x.name, x.rollNumber])).toEqual([
      [s.asha, "Asha Verma", 1],
      [s.bina, "Bina Verma", 2],
      [s.charu, "Charu Verma", 3],
    ]);
  });

  it("is refused with a warning when nobody is moved, and nothing changes", async () => {
    const s = await crowded();
    const res = await lower(s, s.a, { capacity: 2 });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("SECTION_SEATS_BELOW_STUDENTS");
    expect(res.body.message).toBe("Class 4 - A has 3 students, so its seats cannot be 2. It needs at least 3.");
    expect(await seats(s, s.a)).toBe(3);
  });

  it("moves the students chosen to the other section and saves the new seats in one request", async () => {
    const s = await crowded();
    const res = await lower(s, s.a, { capacity: 1, move: { to: s.b, studentIds: [s.bina, s.charu] } });
    expect(res.status).toBe(200);
    expect(await seats(s, s.a)).toBe(1);
    expect(await placesIn(s, s.a)).toEqual([[s.asha, 1]]);
    expect(await placesIn(s, s.b)).toEqual([
      [s.bina, 2],
      [s.charu, 3],
    ]);
    // The class has its sections' seats together: 1 + 40.
    expect((await SchoolClass.findOne({ _id: s.classId, tenantId: s.tenantId }).lean())?.capacity).toBe(41);
    const history = await EnrolmentChange.find({ tenantId: s.tenantId }).lean();
    expect(history.map((h) => h.reason)).toEqual(["Seats of section A reduced", "Seats of section A reduced"]);
  });

  it("refuses too few chosen, a student of another section, or the section itself: nobody is moved", async () => {
    const s = await crowded();
    const dev = await admit(s, s.b, "Dev", 1);
    const few = await lower(s, s.a, { capacity: 1, move: { to: s.b, studentIds: [s.charu] } });
    expect(few.body.code).toBe("SECTION_SEATS_BELOW_STUDENTS");
    const stranger = await lower(s, s.a, { capacity: 1, move: { to: s.b, studentIds: [s.charu, dev] } });
    expect(stranger.body.code).toBe("SECTION_STUDENTS_INVALID");
    const itself = await lower(s, s.a, { capacity: 1, move: { to: s.a, studentIds: [s.charu, s.bina] } });
    expect(itself.body.code).toBe("SECTION_TARGET_INVALID");
    const noSeats = await lower(s, s.a, { move: { to: s.b, studentIds: [s.charu] } });
    expect(noSeats.status).toBe(400);
    expect(await Enrolment.countDocuments({ tenantId: s.tenantId, sectionId: s.a })).toBe(3);
    expect(await seats(s, s.a)).toBe(3);
  });

  it("a class's only section is named as the class in the warning", async () => {
    const s = await setUp();
    await remove(s, s.b);
    await admit(s, s.a, "Asha", 1);
    await admit(s, s.a, "Bina", 2);
    const res = await lower(s, s.a, { capacity: 1 });
    expect(res.body.message).toBe("Class 4 has 2 students, so its seats cannot be 1. It needs at least 2.");
  });
});
