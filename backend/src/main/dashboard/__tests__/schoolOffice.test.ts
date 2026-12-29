import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { Types } from "mongoose";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { admit, auth, day, feeSchool, fromTheStart, pay, post as feePost } from "../../../test/fees";
import { addColleague } from "../../../test/schools";
import { Inquiry } from "../../inquiries/models/Inquiry";
import { Payslip } from "../../payroll/models/Payslip";

/**
 * The money and the front office on the school's home page (2026-12-07, owner: "revenue kya rha, kitna kharcha, reception aur accountant ke end se
 * jo ho raha hai sab"). Every figure must be the same as on its own page: the Day book, Fees > Student fees, Payroll, Inquiries.
 */

const office = (token: string, query = "") => request(app).get(`/api/v1/dashboard/school/office${query}`).set(auth(token));
const RANGE = (from = day(-1), to = day(0)) => `?from=${from}&to=${to}`;
const person = { userId: new Types.ObjectId(), name: "Priya" };

let school: Awaited<ReturnType<typeof feeSchool>>;
let student: string;

async function inquiry(seq: number, status: string, extra: Record<string, unknown> = {}) {
  return Inquiry.create({ tenantId: school.tenantId, seq, number: `INQ-${String(seq).padStart(4, "0")}`, parentName: "Ravi", mobile: `98765432${String(seq).padStart(2, "0")}`, children: [{ name: "Child" }], source: "walk_in", status, createdBy: person, ...extra });
}

beforeEach(async () => {
  await seedSuperAdmin();
  school = await feeSchool();
  student = (await admit(school.token, school.c1, "Asha")).id;
  await fromTheStart(school.tenantId);
  await pay(school.token, student, 5000);
  await pay(school.token, student, 2000, { mode: "upi", reference: "UPI1" });
  const wrong = (await pay(school.token, student, 700)).body.data.receiptId as string;
  await feePost(school.token, `/students/${student}/payments/${wrong}/cancel`, { reason: "Wrong" });
  await feePost(school.token, `/students/${student}/refunds`, { amount: 300, paidOn: day(0), mode: "cash", note: "Caution money" });
  await request(app).post("/api/v1/expenses").set(auth(school.token)).send({ date: day(0), head: "Electricity", title: "November bill", amount: 1200, mode: "cash" });
  await request(app).post("/api/v1/expenses").set(auth(school.token)).send({ date: day(0), head: "Stationery and printing", title: "Chalk", amount: 250, mode: "upi", reference: "U2" });
  await Payslip.create({
    tenantId: school.tenantId, academicYearId: school.yearId, seq: 1, number: "SAL/2026-2027/0001", month: day(0).slice(0, 7), personType: "teacher", personId: new Types.ObjectId(), name: "Meena Singh", post: "Teacher",
    daysInMonth: 30, basic: 10000, gross: 10000, lossOfPay: 0, net: 10000, status: "paid", paid: { on: new Date(`${day(0)}T00:00:00.000Z`), mode: "bank_transfer", reference: "UTR", by: person, at: new Date() },
  });
  await Payslip.create({
    tenantId: school.tenantId, academicYearId: school.yearId, seq: 2, number: "SAL/2026-2027/0002", month: day(0).slice(0, 7), personType: "teacher", personId: new Types.ObjectId(), name: "Ravi Kumar", post: "Teacher",
    daysInMonth: 30, basic: 8000, gross: 8000, lossOfPay: 0, net: 8000, status: "draft",
  });
});

describe("the money of the days picked", () => {
  it("is the day book of the same days, to the rupee", async () => {
    const [home, book] = await Promise.all([office(school.token, RANGE()), request(app).get(`/api/v1/accounts/day-book${RANGE()}`).set(auth(school.token))]);
    expect(home.status).toBe(200);
    const money = home.body.data.money;
    expect(money.totals).toEqual(book.body.data.totals);
    expect(money.totals).toEqual({ fees: 7000, events: 0, refunds: 300, expenses: 1450, salary: 10000, in: 7000, out: 11750, net: -4750 });
    expect(Object.keys(money).sort()).toEqual(["before", "spentOn", "totals"]);
  });

  it("says where every rupee went, and the lines add up to all that went out", async () => {
    const money = (await office(school.token, RANGE())).body.data.money;
    expect(money.spentOn).toEqual([
      { head: "Salaries", amount: 10000 },
      { head: "Electricity", amount: 1200 },
      { head: "Fees given back", amount: 300 },
      { head: "Stationery and printing", amount: 250 },
    ]);
    expect(money.spentOn.reduce((n: number, l: { amount: number }) => n + l.amount, 0)).toBe(money.totals.out);
  });

  it("follows the days picked: other days, other money", async () => {
    expect((await office(school.token, RANGE(day(-10), day(-5)))).body.data.money).toEqual({
      totals: { fees: 0, events: 0, refunds: 0, expenses: 0, salary: 0, in: 0, out: 0, net: 0 },
      before: { fees: 0, events: 0, refunds: 0, expenses: 0, salary: 0, in: 0, out: 0, net: 0 },
      spentOn: [],
    });
    // Tomorrow and the day after are compared with yesterday and today: "before" is the money of today.
    expect((await office(school.token, RANGE(day(1), day(2)))).body.data.money.before).toMatchObject({ in: 7000, out: 11750 });
  });

  it("compares with the same number of days just before", async () => {
    const data = (await office(school.token, RANGE())).body.data;
    expect(data.previous).toEqual({ from: day(-3), to: day(-2) });
    expect(data.money.before).toMatchObject({ in: 0, out: 0, net: 0 });
  });

  it("is today when no days are given, and says what is wrong with bad days", async () => {
    expect((await office(school.token)).body.data).toMatchObject({ from: day(0), to: day(0), money: { totals: { in: 7000 } } });
    expect((await office(school.token, RANGE(day(0), day(-3)))).status).toBe(400);
    expect((await office(school.token, `?from=${day(0)}`)).status).toBe(400);
  });
});

describe("inquiries", () => {
  it("counts the inquiries asked and admitted on those days, and on the days before", async () => {
    await inquiry(1, "new", { nextFollowUp: day(-1) });
    await inquiry(2, "follow_up", { nextFollowUp: day(3) });
    // Admitted that day: the children are counted (2026-12-30, the owner: like New students), two of one family are 2; one still waiting is not.
    await inquiry(3, "follow_up", {
      children: [
        { name: "Aarav", admittedStudentId: new Types.ObjectId(), admittedAt: new Date() },
        { name: "Anaya", admittedStudentId: new Types.ObjectId(), admittedAt: new Date() },
        { name: "Kabir" },
      ],
      followUps: [{ _id: new Types.ObjectId(), at: new Date(), by: person, note: "Admitted to the school", status: "admitted" }],
    });
    await inquiry(4, "not_interested");
    const old = await inquiry(5, "visited");
    await Inquiry.collection.updateOne({ _id: old._id }, { $set: { createdAt: new Date(`${day(-10)}T10:00:00+05:30`) } });
    expect((await office(school.token, RANGE())).body.data.inquiries).toEqual({ asked: 4, askedBefore: 0, admitted: 2, admittedBefore: 0 });
    // Other days: the old inquiry only.
    expect((await office(school.token, RANGE(day(-11), day(-9)))).body.data.inquiries).toEqual({ asked: 1, askedBefore: 0, admitted: 0, admittedBefore: 0 });
  });
});

describe("who sees what", () => {
  it("the accountant sees the money, not the inquiries", async () => {
    const data = (await office(await addColleague(school.tenantId, "accountant"))).body.data;
    expect(data.money).not.toBeNull();
    expect(data.inquiries).toBeNull();
  });

  it("the receptionist sees the inquiries, never the money", async () => {
    const res = await office(await addColleague(school.tenantId, "receptionist"));
    expect(res.status).toBe(200);
    expect(res.body.data.money).toBeNull();
    expect(res.body.data.inquiries).not.toBeNull();
  });

  it("a teacher and a stranger are refused; another school sees none of it", async () => {
    expect((await office(await addColleague(school.tenantId, "teacher"))).status).toBe(403);
    expect((await request(app).get("/api/v1/dashboard/school/office")).status).toBe(401);
    const other = await feeSchool("Moonrise Public School");
    const data = (await office(other.token, RANGE())).body.data;
    expect(data.money.totals).toMatchObject({ in: 0, out: 0 });
    expect(data.inquiries).toMatchObject({ asked: 0, admitted: 0 });
  });
});

describe("needs your attention: the money and the front desk waiting now (2026-12-07)", () => {
  const home = (token: string, query = "") => request(app).get(`/api/v1/dashboard/school${query}`).set(auth(token));
  const line = (attention: { kind: string }[], kind: string) => attention.find((a) => a.kind === kind);

  it("names the cheques to clear, the salary to pay and the follow-ups due, with their rupees", async () => {
    await pay(school.token, student, 1500, { mode: "cheque", reference: "CHQ1" });
    await inquiry(1, "new", { nextFollowUp: day(-1) });
    await inquiry(2, "follow_up", { nextFollowUp: day(3) });
    await inquiry(3, "not_interested", { nextFollowUp: day(-2) });
    const attention = (await home(school.token)).body.data.attention;
    expect(line(attention, "cheques_pending")).toEqual({ kind: "cheques_pending", count: 1, amount: 1500 });
    expect(line(attention, "salary_pending")).toEqual({ kind: "salary_pending", count: 1, amount: 8000 });
    expect(line(attention, "followups_due")).toEqual({ kind: "followups_due", count: 1 });
  });

  it("late fees are the Student fees page's late list: as many students, and what they owe late", async () => {
    const [attention, late] = await Promise.all([home(school.token).then((r) => r.body.data.attention), request(app).get("/api/v1/fees/students?show=late").set(auth(school.token))]);
    const s = late.body.data.summary;
    if (late.body.data.count === 0) expect(line(attention, "fees_late")).toBeUndefined();
    else expect(line(attention, "fees_late")).toEqual({ kind: "fees_late", count: late.body.data.count, amount: s.late + s.previousDue });
  });

  it("names only what this person may open: the accountant gets the money lines, not the follow-ups", async () => {
    await pay(school.token, student, 1500, { mode: "cheque", reference: "CHQ1" });
    await inquiry(1, "new", { nextFollowUp: day(-1) });
    const attention = (await home(await addColleague(school.tenantId, "accountant"))).body.data.attention;
    expect(line(attention, "followups_due")).toBeUndefined();
    expect(line(attention, "salary_pending")).toBeDefined();
    expect(line(attention, "cheques_pending")).toBeDefined();
  });
});

describe("the attendance chart follows the dashboard filter", () => {
  const trend = (query: string) => request(app).get(`/api/v1/dashboard/school/trend${query}`).set(auth(school.token));

  it("gives a point for each day picked, and the share of the days just before", async () => {
    const res = await trend(`?from=${day(-6)}&to=${day(0)}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ period: "days", from: day(-6), to: day(0) });
    expect(res.body.data.points.map((p: { date: string }) => p.date)).toHaveLength(7);
  });

  it("still answers week and month, and refuses bad days", async () => {
    expect((await trend("?period=week")).body.data.period).toBe("week");
    expect((await trend(`?from=${day(0)}`)).status).toBe(400);
    expect((await trend(`?from=${day(0)}&to=${day(-2)}`)).status).toBe(400);
    expect((await trend("")).status).toBe(400);
  });
});
