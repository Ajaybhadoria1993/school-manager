import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { addClass, auth } from "../../../test/timetable";
import { Exam } from "../models/Exam";

/**
 * One exam at a time for a class (2026-12-04, the user: "maine half yearly liya aur annual exam bhi same date ko ban gaya, yeh galat hai; jinka half
 * yearly nahi hai unki class ka koi aur exam ya test rakh lo, wo chalta hai"): on days a class has an exam, no other exam or test of that class can be
 * on; a class that is not in it is free.
 */

const api = "/api/v1/exams";
/** 14 to 26 September, a full exam. */
const HALF = { name: "Half-Yearly Exam", type: "half_yearly", startDate: "2026-09-14", endDate: "2026-09-26" };
const ANNUAL = { name: "Annual Exam", type: "annual", startDate: "2026-09-14", endDate: "2026-09-26" };

async function setUp() {
  const s = await classroomSchool();
  const class9 = await addClass(s.token, "Class 9");
  const class10 = await addClass(s.token, "Class 10");
  const department = async (name: string, classIds: string[]) =>
    (await request(app).post("/api/v1/academics/departments/assign").set(auth(s.token)).send({ name, classIds })).body.data.department.id as string;
  const primary = await department("Primary", [s.class1.id, s.class5.id]);
  const secondary = await department("Secondary", [class9.id, class10.id]);
  const schedule = (body: object) => request(app).post(api).set(auth(s.token)).send(body);
  const change = (id: string, body: object) => request(app).patch(`${api}/${id}`).set(auth(s.token)).send(body);
  const count = async () => ((await request(app).get(api).set(auth(s.token))).body.data.items as unknown[]).length;
  /** The half-yearly of Class 9 and Class 10 only. */
  const boards = async () => (await schedule({ ...HALF, scope: "classes", classIds: [class9.id, class10.id] })).body.data as { id: string };
  return { s, class9, class10, primary, secondary, schedule, change, count, boards };
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("one exam at a time for a class", () => {
  it("refuses a second exam on the same days for classes that already have one, naming the exam and the classes; nothing is made", async () => {
    const { schedule, count } = await setUp();
    expect((await schedule(HALF)).status).toBe(201);
    const res = await schedule(ANNUAL);
    expect(res.status, JSON.stringify(res.body)).toBe(409);
    expect(res.body.code).toBe("EXAM_CLASH");
    expect(res.body.message).toBe("Half-Yearly Exam (14 Sep to 26 Sep 2026) already has Class 1, Class 5, Class 9 and 1 more on these days. Choose other days, or only classes that are not in it.");
    expect(await count()).toBe(1);
  });

  it("a test is refused too, and so is one day shared at either end; the day before and the day after are free", async () => {
    const { schedule } = await setUp();
    expect((await schedule(HALF)).status).toBe(201);
    const test = (name: string, startDate: string, endDate: string) => schedule({ name, type: "unit_test", startDate, endDate });
    expect((await test("Inside", "2026-09-16", "2026-09-16")).status).toBe(409);
    expect((await test("Ends on the first day", "2026-09-10", "2026-09-14")).status).toBe(409);
    expect((await test("Starts on the last day", "2026-09-26", "2026-09-30")).status).toBe(409);
    expect((await test("Around it", "2026-09-01", "2026-10-01")).status).toBe(409);
    expect((await test("Before", "2026-09-07", "2026-09-13")).status).toBe(201);
    expect((await test("After", "2026-09-27", "2026-09-30")).status).toBe(201);
  });

  it("the classes that are not in the exam can have another exam or test on the same days, by classes or by departments", async () => {
    const { s, class10, primary, secondary, schedule, boards, count } = await setUp();
    await boards();
    // Primary (Class 1 and Class 5) is free.
    expect((await schedule({ name: "Primary Unit Test", type: "unit_test", startDate: "2026-09-15", endDate: "2026-09-18", scope: "departments", departmentIds: [primary] })).status).toBe(201);
    // Secondary has Class 9 and Class 10, which write the half-yearly.
    const wing = await schedule({ ...ANNUAL, scope: "departments", departmentIds: [secondary] });
    expect(wing.status).toBe(409);
    expect(wing.body.message).toContain("already has Class 9 and Class 10 on these days");
    // One class of it among free ones is enough to refuse, and only it is named.
    const mixed = await schedule({ name: "Weekly", type: "class_test", startDate: "2026-09-24", endDate: "2026-09-24", scope: "classes", classIds: [class10.id, s.class1.id] });
    expect(mixed.status).toBe(409);
    expect(mixed.body.message).toContain("already has Class 10 on these days");
    // A second test of a class that has the first one.
    const again = await schedule({ name: "Weekly", type: "class_test", startDate: "2026-09-15", endDate: "2026-09-15", scope: "classes", classIds: [s.class1.id] });
    expect(again.status).toBe(409);
    expect(again.body.message).toContain("Primary Unit Test");
    expect(await count()).toBe(2);
  });

  it("an exam cannot be moved onto another, or widened to a class that is busy; what was kept stays", async () => {
    const { s, class9, schedule, change, boards } = await setUp();
    const half = await boards();
    const later = (await schedule({ ...ANNUAL, startDate: "2026-10-05", endDate: "2026-10-09" })).body.data as { id: string };
    const moved = await change(later.id, { startDate: "2026-09-20", endDate: "2026-09-24" });
    expect(moved.status, JSON.stringify(moved.body)).toBe(409);
    expect(moved.body.code).toBe("EXAM_CLASH");
    const test = (await schedule({ name: "Junior Test", type: "unit_test", startDate: "2026-09-15", endDate: "2026-09-16", scope: "classes", classIds: [s.class1.id] })).body.data as { id: string };
    const widened = await change(test.id, { scope: "classes", classIds: [s.class1.id, class9.id] });
    expect(widened.status).toBe(409);
    expect(widened.body.message).toContain("already has Class 9 on these days");
    expect((await Exam.findById(later.id).setOptions({ allTenants: true }).lean())?.startDate.toISOString().slice(0, 10)).toBe("2026-10-05");
    // The exam itself is not its own clash: its days can be changed, and it can be saved again as it is.
    expect((await change(half.id, { startDate: "2026-09-15", endDate: "2026-09-26" })).status).toBe(200);
    expect((await change(half.id, { name: "Half-Yearly 2026", startDate: "2026-09-15" })).status).toBe(200);
  });

  it("two exams that already clash (made before the rule) can still be renamed, and moving one apart settles it", async () => {
    const { s, schedule, change } = await setUp();
    const half = (await schedule(HALF)).body.data as { id: string };
    const kept = (await Exam.findById(half.id).setOptions({ allTenants: true }).lean())!;
    const { _id, ...copy } = kept;
    const annual = await Exam.create({ ...copy, name: "Annual Exam", nameKey: "annual exam", type: "annual" });
    // The whole form is sent again with nothing about days or classes changed.
    expect((await change(half.id, { name: "Half-Yearly", startDate: HALF.startDate, endDate: HALF.endDate, scope: "school", note: "Bring a pencil" })).status).toBe(200);
    expect((await change(annual.id, { startDate: "2026-10-05", endDate: "2026-10-09" })).status).toBe(200);
    expect(s.token).toBeTruthy();
  });
});
