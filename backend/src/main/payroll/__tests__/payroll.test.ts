import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { Types } from "mongoose";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { auth, day, feeSchool } from "../../../test/fees";
import { emailOf, postStaff, postTeacher } from "../../../test/logins";
import { addColleague, PASSWORD } from "../../../test/schools";
import { everyoneAddedToTheApp } from "../../../test/teachers";
import { eachDay } from "../../attendance/services/schoolDays";
import { TeacherAttendance } from "../../attendance/models/TeacherAttendance";
import { StaffMember } from "../../staff/models/StaffMember";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { slipFigures } from "../services/payrollCalc";

// The slips of a month, paused for the school since 2026-12-07 (SLIPS_PAUSED, payrollPaused.test.ts), are tested as they work when switched on.
vi.mock("../constants", async (original) => ({ ...(await original<typeof import("../constants")>()), SLIPS_PAUSED: false }));

const api = "/api/v1/payroll";
const get = (token: string, path: string) => request(app).get(`${api}${path}`).set(auth(token));
const post = (token: string, path: string, body: object = {}) => request(app).post(`${api}${path}`).set(auth(token)).send(body);
const put = (token: string, path: string, body: object) => request(app).put(`${api}${path}`).set(auth(token)).send(body);

/** Last month: a whole month that has passed, inside the test session (which began 150 days ago). */
const MONTH = (() => {
  const [y, m] = todayInIndia().split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
})();
const DAYS_IN = new Date(Date.UTC(Number(MONTH.slice(0, 4)), Number(MONTH.slice(5, 7)), 0)).getUTCDate();
const MONTH_DAYS = eachDay(`${MONTH}-01`, `${MONTH}-${String(DAYS_IN).padStart(2, "0")}`);

const SALARY = { basic: 20000, allowances: [{ name: "HRA", amount: 8000 }, { name: "Travel", amount: 2000 }], deductions: [{ name: "Provident fund", kind: "percent", value: 12 }, { name: "Professional tax", kind: "amount", value: 200 }], paidLeaves: 1 };
const PAY = { paidOn: day(0), mode: "bank_transfer", reference: "UTR123" };

let school: Awaited<ReturnType<typeof feeSchool>>;
let meena: string; // a teacher with a login
let ravi: string; // a teacher without a login
let sita: string; // a staff member with a login

async function slipsOf(token = school.token) {
  return (await get(token, `/months/${MONTH}`)).body.data as { items: { id: string; person: { name: string }; absentDays: number; unpaidDays: number; net: number; gross: number; lossOfPay: number; status: string; notEmployedDays: number }[]; totals: Record<string, number> };
}
const slipOf = async (name: string) => (await slipsOf()).items.find((s) => s.person.name === name)!;

beforeEach(async () => {
  await seedSuperAdmin();
  school = await feeSchool();
  meena = (await postTeacher(school.token, { name: "Meena Singh", login: { username: "meena", password: PASSWORD }, joiningDate: day(-140) })).body.data.id;
  ravi = (await postTeacher(school.token, { name: "Ravi Kumar", joiningDate: day(-140) })).body.data.id;
  sita = (await postStaff(school.token, { name: "Sita Devi", role: "receptionist", login: { username: "sita", password: PASSWORD }, joiningDate: day(-140) })).body.data.id;
  await everyoneAddedToTheApp(school.tenantId, day(-149));
  await StaffMember.collection.updateMany({ tenantId: new Types.ObjectId(school.tenantId) }, { $set: { createdAt: new Date(`${day(-149)}T00:00:00.000Z`) } });
});

describe("paid leave from the school's rule (2026-12-23)", () => {
  it("pays the leave days the rule gives a person for the year, and takes pay for the rest", async () => {
    await put(school.token, `/people/teacher/${meena}`, SALARY);
    const working = MONTH_DAYS.filter((d) => new Date(`${d}T00:00:00Z`).getUTCDay() % 6 !== 0).slice(0, 2);
    for (const date of working) expect((await request(app).put(`/api/v1/attendance/teachers/${meena}/day`).set(auth(school.token)).send({ date, status: "leave" })).status).toBe(200);
    // The salary alone says one paid leave a month.
    await post(school.token, `/months/${MONTH}/generate`);
    const before = (await slipOf("Meena Singh")) as unknown as { leaveDays: number; paidLeaves: number; absentDays: number; unpaidDays: number };
    expect(before).toMatchObject({ leaveDays: 2, paidLeaves: 1, unpaidDays: before.absentDays + 1 });
    // The school's rule gives teachers no paid days: both days of leave are unpaid.
    const rule = await request(app).put("/api/v1/attendance/paid-leave").set(auth(school.token)).send({ teacherDays: 0, staffDays: 0, roles: [], extras: [] });
    expect(rule.status).toBe(200);
    await post(school.token, `/months/${MONTH}/generate`);
    expect(await slipOf("Meena Singh")).toMatchObject({ leaveDays: 2, paidLeaves: 0, unpaidDays: before.absentDays + 2 });
    // Extra days for her alone: both are paid.
    await request(app).put("/api/v1/attendance/paid-leave").set(auth(school.token)).send({ teacherDays: 0, staffDays: 0, roles: [], extras: [{ personType: "teacher", personId: meena, days: 5 }] });
    await post(school.token, `/months/${MONTH}/generate`);
    expect(await slipOf("Meena Singh")).toMatchObject({ leaveDays: 2, paidLeaves: 2, unpaidDays: before.absentDays });
  });
});

describe("one of the staff who also teaches (2026-12-20)", () => {
  it("is paid from the attendance marked as a teacher, not counted absent from the staff's", async () => {
    const amit = await postStaff(school.token, { name: "Amit Sharma", role: "receptionist", alsoTeacher: true, login: { username: "amit", password: PASSWORD }, joiningDate: day(-140) });
    const id = amit.body.data.id as string;
    await everyoneAddedToTheApp(school.tenantId, day(-149));
    await StaffMember.collection.updateMany({ tenantId: new Types.ObjectId(school.tenantId) }, { $set: { createdAt: new Date(`${day(-149)}T00:00:00.000Z`) } });
    const teacherId = (await StaffMember.findOne({ tenantId: school.tenantId, _id: id }).lean())!.teacherId!;
    for (const date of MONTH_DAYS) {
      await TeacherAttendance.collection.insertOne({ tenantId: new Types.ObjectId(school.tenantId), teacherId, date: new Date(`${date}T00:00:00.000Z`), mark: "present", source: "self", lateByMinutes: 0 });
    }
    await put(school.token, `/people/staff/${id}`, SALARY);
    await post(school.token, `/months/${MONTH}/generate`);
    expect(await slipOf("Amit Sharma")).toMatchObject({ absentDays: 0, lossOfPay: 0 });
  });
});

describe("a person's salary", () => {
  it("is set once, read back with the gross, and changed again", async () => {
    const saved = await put(school.token, `/people/teacher/${meena}`, SALARY);
    expect(saved.status).toBe(200);
    expect(saved.body.data.salary).toMatchObject({ basic: 20000, gross: 30000, paidLeaves: 1 });
    expect((await get(school.token, `/people/teacher/${meena}`)).body.data.salary.allowances).toHaveLength(2);
    await put(school.token, `/people/teacher/${meena}`, { ...SALARY, basic: 22000 });
    expect((await get(school.token, `/people/teacher/${meena}`)).body.data.salary.gross).toBe(32000);
  });

  it("says what is wrong, box by box", async () => {
    const bad = await put(school.token, `/people/teacher/${meena}`, { basic: -5, allowances: [{ name: "", amount: 1 }], deductions: [{ name: "PF", kind: "percent", value: 150 }] });
    expect(bad.status).toBe(400);
    const paths = bad.body.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(["basic", "allowances.0.name", "deductions.0.value"]));
    expect((await put(school.token, `/people/teacher/${meena}`, { basic: 0 })).body.details[0].path).toBe("basic");
    const same = await put(school.token, `/people/teacher/${meena}`, { basic: 1000, allowances: [{ name: "HRA", amount: 1 }], deductions: [{ name: "hra", kind: "amount", value: 1 }] });
    expect(same.status).toBe(400);
  });

  it("deductions that come to more than the pay are refused (QA 2026-12-12)", async () => {
    const over = await put(school.token, `/people/teacher/${meena}`, { basic: 30000, deductions: [{ name: "Loan", kind: "amount", value: 50000 }] });
    expect(over.status).toBe(400);
    expect(over.body.details[0]).toMatchObject({ path: "deductions", message: "The deductions (₹50,000) are more than the pay (₹30,000)" });
    // A percentage is of the basic pay, as the slip takes it.
    expect((await put(school.token, `/people/teacher/${meena}`, { basic: 30000, deductions: [{ name: "PF", kind: "percent", value: 12 }, { name: "Loan", kind: "amount", value: 20000 }] })).status).toBe(200);
  });

  it("is listed for everyone who works here, with who has none yet", async () => {
    await put(school.token, `/people/teacher/${meena}`, SALARY);
    const list = (await get(school.token, "/people")).body.data;
    expect(list.items.map((i: { name: string }) => i.name)).toEqual(["Meena Singh", "Ravi Kumar", "Sita Devi"]);
    expect(list.withSalary).toBe(1);
    expect(list.without).toBe(2);
    expect((await get(school.token, "/people?type=staff")).body.data.items).toHaveLength(1);
    expect((await get(school.token, "/people?q=rav")).body.data.items[0].name).toBe("Ravi Kumar");
  });

  it("adds up what the school pays in a month (2026-12-07, owner: \"teacher staff ka total monthly kharcha kitna hai\"): teachers, staff and all, of the people working, whatever the list shows", async () => {
    await put(school.token, `/people/teacher/${meena}`, SALARY);
    await put(school.token, `/people/teacher/${ravi}`, { basic: 15000 });
    await put(school.token, `/people/staff/${sita}`, { basic: 9000, allowances: [{ name: "Travel", amount: 500 }] });
    const totals = { teachers: { people: 2, monthly: 45000 }, staff: { people: 1, monthly: 9500 }, all: { people: 3, monthly: 54500 } };
    expect((await get(school.token, "/people")).body.data.totals).toEqual(totals);
    // A search or the Teachers / Staff choice narrows the list, never the totals.
    expect((await get(school.token, "/people?type=staff&q=sita")).body.data.totals).toEqual(totals);
  });

  it("is not set for a person of another school or one that is not there", async () => {
    expect((await put(school.token, `/people/teacher/${"0".repeat(24)}`, SALARY)).status).toBe(404);
    const other = await feeSchool("Moonrise Public School");
    expect((await put(other.token, `/people/teacher/${meena}`, SALARY)).status).toBe(404);
    expect((await get(other.token, `/people/teacher/${meena}`)).status).toBe(404);
  });
});

describe("making a month's slips", () => {
  it("makes one for each person with a salary, and names those without", async () => {
    await put(school.token, `/people/teacher/${meena}`, SALARY);
    const made = await post(school.token, `/months/${MONTH}/generate`);
    expect(made.status).toBe(200);
    expect(made.body.data).toMatchObject({ made: 1, updated: 0, kept: 0 });
    expect(made.body.data.without.sort()).toEqual(["Ravi Kumar", "Sita Devi"]);
    expect(made.body.data.items[0]).toMatchObject({ number: "SAL/2026-2027/0001", status: "draft", gross: 30000 });
    // Again: the draft is worked out again, not made twice.
    const again = (await post(school.token, `/months/${MONTH}/generate`)).body.data;
    expect(again).toMatchObject({ made: 0, updated: 1 });
    expect(again.items).toHaveLength(1);
  });

  it("takes pay for the days a person with a login was absent, by the school's own attendance rule", async () => {
    await put(school.token, `/people/teacher/${meena}`, SALARY);
    await post(school.token, `/months/${MONTH}/generate`);
    const s = await slipOf("Meena Singh");
    // Nobody marked anything: every working day of the month that passed is an absence.
    expect(s.absentDays).toBeGreaterThan(15);
    expect(s.unpaidDays).toBe(s.absentDays);
    const expected = slipFigures({ basic: 20000, allowances: SALARY.allowances, deductions: [{ name: "pf", kind: "percent", value: 12 }, { name: "pt", kind: "amount", value: 200 }], daysInMonth: DAYS_IN, notEmployedDays: 0, absentDays: s.absentDays, leaveDays: 0, paidLeaves: 1, unpaidDaysOverride: null, adjustments: [] });
    expect(s.lossOfPay).toBe(expected.lossOfPay);
    expect(s.net).toBe(expected.net);
  });

  it("pays in full a person who came every day", async () => {
    await put(school.token, `/people/teacher/${meena}`, SALARY);
    for (const date of MONTH_DAYS) await TeacherAttendance.create({ tenantId: school.tenantId, academicYearId: school.yearId, teacherId: meena, date: new Date(`${date}T00:00:00.000Z`), mark: "present", source: "school" });
    await post(school.token, `/months/${MONTH}/generate`);
    expect(await slipOf("Meena Singh")).toMatchObject({ absentDays: 0, unpaidDays: 0, lossOfPay: 0, net: 27400 });
  });

  it("does not count a day against a person who has no login (they cannot mark)", async () => {
    await put(school.token, `/people/teacher/${ravi}`, SALARY);
    await post(school.token, `/months/${MONTH}/generate`);
    expect(await slipOf("Ravi Kumar")).toMatchObject({ absentDays: 0, net: 27400 });
  });

  it("does not pay the days before a person joined", async () => {
    const late = (await postTeacher(school.token, { name: "Late Joiner", joiningDate: `${MONTH}-11` })).body.data.id;
    await everyoneAddedToTheApp(school.tenantId, day(-149));
    await put(school.token, `/people/teacher/${late}`, SALARY);
    await post(school.token, `/months/${MONTH}/generate`);
    const s = await slipOf("Late Joiner");
    expect(s.notEmployedDays).toBe(10);
    expect(s.unpaidDays).toBe(10);
    expect(s.lossOfPay).toBe(Math.round((30000 * 10 * 100) / DAYS_IN) / 100);
  });

  it("only for a month that has come and is in the session", async () => {
    await put(school.token, `/people/teacher/${meena}`, SALARY);
    const next = (() => {
      const [y, m] = todayInIndia().split("-").map(Number);
      return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
    })();
    expect((await post(school.token, `/months/${next}/generate`)).body.details[0].path).toBe("month");
    expect((await post(school.token, "/months/2020-01/generate")).status).toBe(400);
    expect((await post(school.token, "/months/2026-13/generate")).status).toBe(400);
  });

  it("can include a person who has left, by name", async () => {
    await put(school.token, `/people/teacher/${ravi}`, SALARY);
    await request(app).patch(`/api/v1/staff/teachers/${ravi}`).set(auth(school.token)).send({ isActive: false });
    const none = (await post(school.token, `/months/${MONTH}/generate`)).body.data;
    expect(none.items).toHaveLength(0);
    const named = (await post(school.token, `/months/${MONTH}/generate`, { people: [{ type: "teacher", id: ravi }] })).body.data;
    expect(named.made).toBe(1);
    expect((await post(school.token, `/months/${MONTH}/generate`, { people: [{ type: "teacher", id: "0".repeat(24) }] })).status).toBe(404);
  });
});

describe("changing a draft", () => {
  beforeEach(async () => {
    await put(school.token, `/people/teacher/${ravi}`, SALARY);
    await post(school.token, `/months/${MONTH}/generate`);
  });

  it("takes the accountant's unpaid days and her bonus and advance lines, and keeps them when the month is made again", async () => {
    const s = await slipOf("Ravi Kumar");
    const edited = await put(school.token, `/slips/${s.id}`, { unpaidDays: 2, adjustments: [{ name: "Diwali bonus", amount: 3000 }, { name: "Advance", amount: -1000 }], note: "Two days without pay" });
    expect(edited.status).toBe(200);
    expect(edited.body.data).toMatchObject({ unpaidDays: 2, unpaidDaysOverride: 2, note: "Two days without pay" });
    expect(edited.body.data.net).toBe(27400 - Math.round((30000 * 2 * 100) / DAYS_IN) / 100 + 2000);
    await post(school.token, `/months/${MONTH}/generate`);
    expect((await get(school.token, `/slips/${s.id}`)).body.data).toMatchObject({ unpaidDays: 2, adjustments: [{ name: "Diwali bonus", amount: 3000 }, { name: "Advance", amount: -1000 }] });
    // Giving the days back to the attendance.
    expect((await put(school.token, `/slips/${s.id}`, { unpaidDays: null })).body.data.unpaidDaysOverride).toBeNull();
  });

  it("says what is wrong", async () => {
    const s = await slipOf("Ravi Kumar");
    expect((await put(school.token, `/slips/${s.id}`, { unpaidDays: 40 })).body.details[0].path).toBe("unpaidDays");
    expect((await put(school.token, `/slips/${s.id}`, { adjustments: [{ name: "x", amount: 0 }] })).body.details[0].path).toBe("adjustments.0.amount");
    expect((await put(school.token, `/slips/${"0".repeat(24)}`, {})).status).toBe(404);
  });
});

describe("paying", () => {
  beforeEach(async () => {
    await put(school.token, `/people/teacher/${meena}`, SALARY);
    await put(school.token, `/people/staff/${sita}`, SALARY);
    await post(school.token, `/months/${MONTH}/generate`);
  });

  it("marks one slip paid, once, and tells the person", async () => {
    const s = await slipOf("Meena Singh");
    expect((await post(school.token, `/slips/${s.id}/pay`, { paidOn: day(0), mode: "cheque" })).body.details[0]).toEqual({ path: "reference", message: "Write the cheque or transaction number" });
    expect((await post(school.token, `/slips/${s.id}/pay`, { ...PAY, paidOn: day(3) })).body.details[0].path).toBe("paidOn");
    const paid = await post(school.token, `/slips/${s.id}/pay`, PAY);
    expect(paid.body.data).toMatchObject({ status: "paid", paid: { mode: "bank_transfer", reference: "UTR123" } });
    expect((await post(school.token, `/slips/${s.id}/pay`, PAY)).body.code).toBe("PAYSLIP_PAID");
    expect((await put(school.token, `/slips/${s.id}`, { unpaidDays: 0 })).body.code).toBe("PAYSLIP_PAID");
    // A paid slip is left alone when the month is made again.
    expect((await post(school.token, `/months/${MONTH}/generate`)).body.data.kept).toBe(1);
    const totals = (await slipsOf()).totals;
    expect(totals).toMatchObject({ slips: 2, paidCount: 1, draftCount: 1 });
    expect(totals.paid).toBe(paid.body.data.net);
  });

  it("pays all the drafts at once, or the ones named", async () => {
    const meenaSlip = await slipOf("Meena Singh");
    const some = await post(school.token, `/months/${MONTH}/pay`, { ...PAY, slipIds: [meenaSlip.id] });
    expect(some.body.data.paid).toBe(1);
    const rest = await post(school.token, `/months/${MONTH}/pay`, PAY);
    expect(rest.body.data.paid).toBe(1);
    expect((await post(school.token, `/months/${MONTH}/pay`, PAY)).body.code).toBe("NOTHING_TO_PAY");
  });

  it("opens a paid slip again with a reason, and keeps that in its history", async () => {
    const s = await slipOf("Meena Singh");
    expect((await post(school.token, `/slips/${s.id}/reopen`, { reason: "x" })).body.code).toBe("PAYSLIP_NOT_PAID");
    await post(school.token, `/slips/${s.id}/pay`, PAY);
    expect((await post(school.token, `/slips/${s.id}/reopen`, {})).status).toBe(400);
    const open = await post(school.token, `/slips/${s.id}/reopen`, { reason: "Transfer failed" });
    expect(open.body.data).toMatchObject({ status: "draft", paid: null, reopened: [{ reason: "Transfer failed" }] });
  });

  it("is told to the person's own list, which holds only what is paid", async () => {
    const sitaToken = (await request(app).post("/api/v1/auth/login").send({ identifier: emailOf("sita"), password: PASSWORD })).body.data.accessToken as string;
    expect((await get(sitaToken, "/mine")).body.data.items).toEqual([]);
    const s = await slipOf("Sita Devi");
    await post(school.token, `/slips/${s.id}/pay`, PAY);
    const mine = (await get(sitaToken, "/mine")).body.data.items;
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ month: MONTH, person: { name: "Sita Devi" } });
    // Her slip as a PDF, without any permission of the accountant's; another person's is refused.
    const pdf = await request(app).get(`/api/v1/accounts/papers/salary-slip/${s.id}`).set(auth(sitaToken)).buffer(true).parse((r, done) => {
      const parts: Buffer[] = [];
      r.on("data", (c: Buffer) => parts.push(c));
      r.on("end", () => done(null, Buffer.concat(parts)));
    });
    expect(pdf.status).toBe(200);
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");
    const other = await slipOf("Meena Singh");
    await post(school.token, `/slips/${other.id}/pay`, PAY);
    expect((await request(app).get(`/api/v1/accounts/papers/salary-slip/${other.id}`).set(auth(sitaToken))).status).toBe(403);
    expect((await get(sitaToken, `/months/${MONTH}`)).status).toBe(403);
  });
});

describe("who may", () => {
  it("lets the accountant do it all, a receptionist see and do nothing, and everyone read only their own", async () => {
    const accountant = await addColleague(school.tenantId, "accountant");
    expect((await put(accountant, `/people/teacher/${meena}`, SALARY)).status).toBe(200);
    expect((await post(accountant, `/months/${MONTH}/generate`)).status).toBe(200);
    const reception = await addColleague(school.tenantId, "receptionist");
    expect((await get(reception, "/people")).status).toBe(403);
    expect((await put(reception, `/people/teacher/${meena}`, SALARY)).status).toBe(403);
    expect((await post(reception, `/months/${MONTH}/generate`)).status).toBe(403);
    expect((await get(reception, "/mine")).status).toBe(200);
    expect((await request(app).get(`${api}/people`)).status).toBe(401);
  });
});

describe("the salary slip", () => {
  it("is a PDF for whoever may see payroll", async () => {
    await put(school.token, `/people/teacher/${meena}`, SALARY);
    await post(school.token, `/months/${MONTH}/generate`);
    const s = await slipOf("Meena Singh");
    const res = await request(app).get(`/api/v1/accounts/papers/salary-slip/${s.id}`).set(auth(school.token)).buffer(true).parse((r, done) => {
      const parts: Buffer[] = [];
      r.on("data", (c: Buffer) => parts.push(c));
      r.on("end", () => done(null, Buffer.concat(parts)));
    });
    expect(res.status).toBe(200);
    expect(res.headers["content-disposition"]).toContain(`Salary-slip-${MONTH}-Meena-Singh.pdf`);
    expect((res.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");
  });
});
