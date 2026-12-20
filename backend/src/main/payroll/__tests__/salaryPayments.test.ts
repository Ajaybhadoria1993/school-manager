import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { auth, day, feeSchool } from "../../../test/fees";
import { emailOf, postStaff, postTeacher } from "../../../test/logins";
import { addColleague } from "../../../test/schools";
import { clock } from "../../../utils/clock";
import { HistoryService } from "../../history/services/history.service";
import { NotificationService } from "../../notifications/services/notification.service";
import { monthName } from "../services/payroll.service";
import { todayInIndia } from "../../students/schemas/students.schemas";

/**
 * "Salary de di" (2026-12-13, owner: "button do aur upar all ka button do, single click par sabko de di aur ek ek karke bhi kar sakte hain; galti se
 * click na ho to modal, phir bhi galti ho jaye to 24 ghante ke andar revert"). Salary slips stay paused: a payment is its own record, counted in the
 * day book, and can be undone for 24 hours.
 */

const api = "/api/v1/payroll";
const MONTH = todayInIndia().slice(0, 7);
const HOUR = 60 * 60 * 1000;

let school: Awaited<ReturnType<typeof feeSchool>>;
let accountant: string;
let meena: string; // teacher, 25,000
let ravi: string; // teacher, no salary set
let sita: string; // staff, 15,000

const get = (token: string, path: string) => request(app).get(`${api}${path}`).set(auth(token));
const post = (token: string, path: string, body: object = {}) => request(app).post(`${api}${path}`).set(auth(token)).send(body);
const pay = (token: string, body: object = {}) => post(token, "/payments", { month: MONTH, paidOn: day(0), mode: "cash", ...body });
const people = async (token = accountant, month = MONTH) => (await get(token, `/people?month=${month}`)).body.data;
const row = async (name: string) => (await people()).items.find((p: { name: string }) => p.name === name);
const dayBook = async () => (await request(app).get(`/api/v1/accounts/day-book?from=${day(0)}&to=${day(0)}`).set(auth(school.token))).body.data;
const teacherOf = (id: string) => [{ type: "teacher", id }];

beforeEach(async () => {
  vi.restoreAllMocks();
  await seedSuperAdmin();
  school = await feeSchool();
  meena = (await postTeacher(school.token, { name: "Meena Singh", joiningDate: day(-140) })).body.data.id;
  ravi = (await postTeacher(school.token, { name: "Ravi Kumar", joiningDate: day(-140) })).body.data.id;
  sita = (await postStaff(school.token, { name: "Sita Devi", role: "receptionist", joiningDate: day(-140) })).body.data.id;
  await request(app).put(`${api}/people/teacher/${meena}`).set(auth(school.token)).send({ basic: 25000 });
  await request(app).put(`${api}/people/staff/${sita}`).set(auth(school.token)).send({ basic: 15000 });
  accountant = await addColleague(school.tenantId, "accountant");
});

describe("salary given to one person", () => {
  it("is written with the salary of that person, shows on the month and counts in the day book", async () => {
    const before = await people();
    expect(before.month).toMatchObject({ month: MONTH, paid: { people: 0, amount: 0 }, due: { people: 2, amount: 40000 }, batch: null });
    expect(before.items.find((p: { name: string }) => p.name === "Meena Singh")).toMatchObject({ canPay: true, paid: null });
    expect(before.items.find((p: { name: string }) => p.name === "Ravi Kumar")).toMatchObject({ canPay: false, paid: null });

    const done = await pay(accountant, { people: teacherOf(meena) });
    expect(done.status, JSON.stringify(done.body)).toBe(201);
    expect(done.body.data).toMatchObject({ paid: 1, amount: 25000 });

    expect(await row("Meena Singh")).toMatchObject({ canPay: false, paid: { amount: 25000, on: day(0), mode: "cash", undoUntil: expect.any(String) } });
    expect((await people()).month).toMatchObject({ paid: { people: 1, amount: 25000 }, due: { people: 1, amount: 15000 } });
    const book = await dayBook();
    expect(book.totals).toMatchObject({ salary: 25000, out: 25000 });
    expect(book.entries).toEqual([expect.objectContaining({ type: "salary", title: "Meena Singh", detail: `Salary ${MONTH}`, out: 25000, mode: "cash", paper: null })]);
    expect(book.entries[0].number).toMatch(/^SAL\//);
  });

  it("can be another amount than the salary (an advance cut, a bonus)", async () => {
    expect((await pay(accountant, { people: [{ type: "teacher", id: meena, amount: 22000 }] })).status).toBe(201);
    expect((await dayBook()).totals.salary).toBe(22000);
  });

  it("is not given twice for a month, and says who already has it", async () => {
    await pay(accountant, { people: teacherOf(meena) });
    const again = await pay(accountant, { people: teacherOf(meena) });
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ code: "SALARY_ALREADY_PAID", message: "Meena Singh already has this month's salary" });
    expect((await dayBook()).totals.salary).toBe(25000);
  });

  it("asks for an amount when no salary is set, and for a number with a cheque or a transfer", async () => {
    const none = await pay(accountant, { people: teacherOf(ravi) });
    expect(none.status).toBe(400);
    expect(none.body.details[0]).toMatchObject({ path: "amount", message: "Enter the amount" });
    const cheque = await pay(accountant, { people: teacherOf(meena), mode: "cheque" });
    expect(cheque.status).toBe(400);
    expect(cheque.body.details[0].path).toBe("reference");
  });

  it("refuses a day in the future, a month that has not come and a day before the month", async () => {
    expect((await pay(accountant, { people: teacherOf(meena), paidOn: day(1) })).body.details[0].path).toBe("paidOn");
    expect((await pay(accountant, { people: teacherOf(meena), month: day(40).slice(0, 7) })).body.details[0].path).toBe("month");
    const early = await pay(accountant, { people: teacherOf(meena), paidOn: day(-40) });
    expect(early.body.details[0].path).toBe("paidOn");
  });

  it("only for someone who may change salaries", async () => {
    const teacher = await addColleague(school.tenantId, "teacher");
    expect((await pay(teacher, { people: teacherOf(meena) })).status).toBe(403);
  });
});

// 2026-12-17: ₹1 of ₹1,000 showed the month as "Paid" with nothing left.
describe("salary given in parts", () => {
  const part = (amount?: number, final?: boolean) => pay(accountant, { people: [{ type: "teacher", id: meena, ...(amount && { amount }), ...(final && { final }) }] });
  const meenaRow = () => row("Meena Singh");
  const undo = (id: string) => request(app).post(`${api}/payments/${id}/undo`).set(auth(accountant)).send({});

  it("keeps what was not given to be paid, and gives it later", async () => {
    expect((await part(1000)).status).toBe(201);
    expect(await meenaRow()).toMatchObject({ canPay: true, paid: { amount: 1000, left: 24000 } });
    expect((await people()).month).toMatchObject({ paid: { people: 1, amount: 1000 }, due: { people: 2, amount: 39000 } });

    // With no amount, what is left is given.
    expect((await part()).body.data).toMatchObject({ paid: 1, amount: 24000 });
    expect(await meenaRow()).toMatchObject({ canPay: false, paid: { amount: 25000, last: 24000, left: 0 } });
    expect((await dayBook()).totals.salary).toBe(25000);
    expect((await part(1)).body.code).toBe("SALARY_ALREADY_PAID");
  });

  it("is done with less when nothing more is to be paid", async () => {
    await part(22000, true);
    expect(await meenaRow()).toMatchObject({ canPay: false, paid: { amount: 22000, left: 0 } });
    expect((await people()).month).toMatchObject({ due: { people: 1, amount: 15000 } });
  });

  it("refuses more than what is left of a part-paid month", async () => {
    await part(20000);
    const over = await part(25000);
    expect(over.status).toBe(400);
    expect(over.body.details[0]).toMatchObject({ path: "amount", message: "Only ₹5,000 is left for this month" });
  });

  it("undoes the latest part only, and it can be given again", async () => {
    await part(10000);
    await part(5000);
    expect((await undo((await meenaRow()).paid.id)).status).toBe(200);
    expect(await meenaRow()).toMatchObject({ canPay: true, paid: { amount: 10000, left: 15000 } });
    expect((await part(15000)).status).toBe(201);
    expect(await meenaRow()).toMatchObject({ canPay: false, paid: { amount: 25000, left: 0 } });
  });

  it("is completed by Pay all with only what is left", async () => {
    await part(20000);
    expect((await pay(accountant)).body.data).toMatchObject({ paid: 2, amount: 20000 });
    expect((await people()).month).toMatchObject({ paid: { people: 2, amount: 40000 }, due: { people: 0, amount: 0 } });
  });

  it("writes one part when two taps land together", async () => {
    await Promise.all([part(10000), part(10000)]);
    expect((await dayBook()).totals.salary).toBe(10000);
  });
});

describe("Pay all", () => {
  it("gives everyone with a salary their own, leaving out who has it and who has none", async () => {
    await pay(accountant, { people: teacherOf(meena) });
    const all = await pay(accountant);
    expect(all.status, JSON.stringify(all.body)).toBe(201);
    expect(all.body.data).toMatchObject({ paid: 1, amount: 15000 });
    expect((await dayBook()).totals.salary).toBe(40000);
    const none = await pay(accountant);
    expect(none.status).toBe(409);
    expect(none.body.code).toBe("NOTHING_TO_PAY");
  });

  it("by bank transfer needs no number, as each person's is different", async () => {
    expect((await pay(accountant, { mode: "bank_transfer" })).status).toBe(201);
  });
});

describe("undoing a payment", () => {
  it("within 24 hours takes it out of the day book, and it can be given again", async () => {
    await pay(accountant, { people: teacherOf(meena) });
    const id = (await row("Meena Singh")).paid.id;
    const undone = await post(accountant, `/payments/${id}/undo`);
    expect(undone.status, JSON.stringify(undone.body)).toBe(200);
    expect((await dayBook()).totals.salary).toBe(0);
    expect(await row("Meena Singh")).toMatchObject({ canPay: true, paid: null });
    expect((await post(accountant, `/payments/${id}/undo`)).body.code).toBe("SALARY_UNDONE");
    expect((await pay(accountant, { people: teacherOf(meena) })).status).toBe(201);
  });

  it("is refused after 24 hours to the accountant, and the page no longer offers it to them", async () => {
    await pay(accountant, { people: teacherOf(meena) });
    const id = (await row("Meena Singh")).paid.id;
    const now = Date.now();
    vi.spyOn(clock, "now").mockReturnValue(new Date(now + 25 * HOUR));
    const late = await post(accountant, `/payments/${id}/undo`);
    expect(late.status).toBe(409);
    expect(late.body).toMatchObject({ code: "UNDO_TIME_OVER", message: "After 24 hours only the school admin can undo a salary" });
    expect((await row("Meena Singh")).paid).toMatchObject({ undoUntil: null, canUndo: false });
  });

  it("can still be undone by the school admin after 24 hours, one person or a whole Pay all", async () => {
    await pay(accountant, { people: teacherOf(meena) });
    await pay(accountant);
    const now = Date.now();
    vi.spyOn(clock, "now").mockReturnValue(new Date(now + 90 * 24 * HOUR));
    const seen = await people(school.token);
    const meenaRow = seen.items.find((p: { name: string }) => p.name === "Meena Singh");
    expect(meenaRow.paid).toMatchObject({ undoUntil: null, canUndo: true });
    expect(seen.month.batch).toMatchObject({ people: 1, amount: 15000, undoUntil: null });
    expect((await people()).month.batch).toBeNull();
    expect((await post(accountant, `/payments/batch/${seen.month.batch.id}/undo`)).body.code).toBe("UNDO_TIME_OVER");
    expect((await post(school.token, `/payments/batch/${seen.month.batch.id}/undo`)).status).toBe(200);
    expect((await post(school.token, `/payments/${meenaRow.paid.id}/undo`)).status).toBe(200);
    expect((await dayBook()).totals.salary).toBe(0);
  });

  it("can be undone after 24 hours by an accountant the school gave that box", async () => {
    await pay(accountant, { people: teacherOf(meena) });
    const id = (await row("Meena Singh")).paid.id;
    const given = await request(app).put("/api/v1/permissions/accountant").set(auth(school.token)).send({ permissions: ["payroll.undo"] });
    expect(given.status, JSON.stringify(given.body)).toBe(200);
    const now = Date.now();
    vi.spyOn(clock, "now").mockReturnValue(new Date(now + 25 * HOUR));
    expect((await row("Meena Singh")).paid).toMatchObject({ canUndo: true });
    expect((await post(accountant, `/payments/${id}/undo`)).status).toBe(200);
  });

  it("a whole Pay all is undone at once, leaving those paid one by one", async () => {
    await pay(accountant, { people: teacherOf(meena) });
    await pay(accountant);
    const batch = (await people()).month.batch;
    expect(batch).toMatchObject({ people: 1, amount: 15000 });
    const undone = await post(accountant, `/payments/batch/${batch.id}/undo`);
    expect(undone.status, JSON.stringify(undone.body)).toBe(200);
    expect(undone.body.data).toMatchObject({ undone: 1 });
    expect((await dayBook()).totals.salary).toBe(25000);
    expect((await people()).month.batch).toBeNull();
  });
});

describe("the person who is paid", () => {
  const PASSWORD = "Passw0rd!23";
  let kiran: string; // a teacher with a login
  let token: string;

  beforeEach(async () => {
    kiran = (await postTeacher(school.token, { name: "Kiran Rao", joiningDate: day(-140), login: { username: "kiran", password: PASSWORD } })).body.data.id;
    await request(app).put(`${api}/people/teacher/${kiran}`).set(auth(school.token)).send({ basic: 30000 });
    token = (await request(app).post("/api/v1/auth/login").send({ identifier: emailOf("kiran"), password: PASSWORD })).body.data.accessToken;
  });

  const mine = async () => (await get(token, "/mine")).body.data;
  const bell = async () => {
    await NotificationService.idle();
    const items = (await request(app).get("/api/v1/notifications").set(auth(token))).body.data.items as { kind: string; title: string; body: string; link: string }[];
    return items.filter((n) => n.kind === "salary.paid");
  };

  it("sees it in My salary and is told, and is told again when it is taken back", async () => {
    expect((await mine()).given).toEqual([]);
    await pay(accountant, { people: teacherOf(kiran) });
    expect((await mine()).given).toEqual([expect.objectContaining({ month: MONTH, amount: 30000, on: day(0), mode: "cash", number: expect.stringMatching(/^SAL\//) })]);
    expect(await bell()).toEqual([expect.objectContaining({ title: `Salary for ${monthName(MONTH)} paid`, body: "₹30,000 by cash", link: "/my-salary" })]);

    const id = (await row("Kiran Rao")).paid.id;
    await post(accountant, `/payments/${id}/undo`);
    expect((await mine()).given).toEqual([]);
    expect((await bell())[0]).toMatchObject({ title: `Salary for ${monthName(MONTH)} taken back`, body: "The school undid the entry of ₹30,000" });
  });

  it("is told by Pay all too, and sees only their own", async () => {
    await pay(accountant);
    expect((await mine()).given).toEqual([expect.objectContaining({ amount: 30000 })]);
    expect(await bell()).toHaveLength(1);
  });
});

describe("History", () => {
  it("says in words who paid a salary and who undid it", async () => {
    await pay(accountant, { people: teacherOf(meena) });
    await post(accountant, `/payments/${(await row("Meena Singh")).paid.id}/undo`);
    await HistoryService.idle();
    const items = (await request(app).get("/api/v1/history?areas=payroll").set(auth(school.token))).body.data.items as { did: string }[];
    expect(items.map((i) => i.did).slice(0, 2)).toEqual(["undid a salary payment", "paid salary"]);
  });
});
