import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { Types } from "mongoose";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { addColleague } from "../../../test/schools";
import { account, admit, auth, day, del, DUE_DAYS, feeSchool, fromTheStart, get, NEW_TOTAL, OLD_TOTAL, pay, post, put, type Account } from "../../../test/fees";
import { Enrolment } from "../../students/models/Enrolment";
import { FeeAccount } from "../models/FeeAccount";

/**
 * Student fees (docs/fees.md): every student's fees from their class, what is paid and what is due; receipts and their cancelling; a student's
 * own fees, discount and final settlement; and the dues of an earlier year.
 */
const details = (res: request.Response) => res.body.details as { path: string; message: string }[];
const message = (res: request.Response) => details(res)?.[0]?.message ?? (res.body.message as string);
const lineNames = (a: Account) => a.lines.map((l) => l.name);
const line = (a: Account, name: string) => a.lines.find((l) => l.name === name)!;
const list = async (token: string, query = "") => {
  const res = await get(token, `/students${query}`);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.data;
};

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("the student fees list", () => {
  it("gives every student their class's full fees, class by class", async () => {
    const s = await feeSchool();
    await admit(s.token, s.c1, "Asha");
    await admit(s.token, s.c1, "Bina", day(-5));
    await admit(s.token, s.c2, "Charu");
    const data = await list(s.token);
    expect(data.year).toMatchObject({ name: "2026-2027", status: "active" });
    expect(data.today).toBe(day(0));
    expect(data.summary).toMatchObject({ students: 3, total: NEW_TOTAL * 2, paid: 0, due: NEW_TOTAL * 2, today: 0, previousDue: 0 });
    expect(data.classes).toEqual([
      expect.objectContaining({ id: s.c1, name: "Class 1", students: 2, total: NEW_TOTAL * 2, paid: 0, due: NEW_TOTAL * 2, dueNow: 17000 * 2 }),
      expect.objectContaining({ id: s.c2, name: "Class 2", students: 1, total: 0, due: 0 }),
    ]);
    expect(data.items).toBeNull();
  });

  it("lists a class's students with their parent, and a fee passed before they joined as due, not late", async () => {
    const s = await feeSchool();
    await admit(s.token, s.c1, "Asha");
    const bina = await admit(s.token, s.c1, "Bina", day(-5));
    const data = await list(s.token, `?classId=${s.c1}`);
    expect(data.items.map((i: { name: string }) => i.name)).toEqual(["Asha Verma", "Bina Verma"]);
    // Asha was here when two instalments passed: they and the admission fees are late. Bina joined after: only the admission fees are.
    expect(data.items[0]).toMatchObject({ type: "new", total: NEW_TOTAL, paid: 0, due: NEW_TOTAL, dueNow: 17000, late: 17000, left: false, classLabel: "Class 1" });
    expect(data.items[1]).toMatchObject({ studentId: bina.id, admissionNumber: bina.admissionNumber, dueNow: 17000, late: 7000 });
    expect(data.items[1].guardian).toEqual({ name: "Parent of Bina", mobile: bina.guardians[0].mobile });
    expect(data.summary).toMatchObject({ students: 2, total: NEW_TOTAL * 2 });
    expect(data).toMatchObject({ page: 1, count: 2 });
  });

  it("searches by name, admission number or mobile, and filters who owes", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const bina = await admit(s.token, s.c1, "Bina");
    await admit(s.token, s.c2, "Charu");
    const names = async (query: string) => (await list(s.token, query)).items.map((i: { name: string }) => i.name);
    expect(await names("?q=bin")).toEqual(["Bina Verma"]);
    expect(await names(`?q=${asha.admissionNumber}`)).toEqual(["Asha Verma"]);
    expect(await names(`?q=${bina.guardians[0].mobile}`)).toEqual(["Bina Verma"]);
    expect(await names("?show=due")).toEqual(["Asha Verma", "Bina Verma"]);
    expect(await names("?show=paid")).toEqual([]);
    expect((await pay(s.token, asha.id, NEW_TOTAL)).status).toBe(201);
    expect(await names("?show=paid")).toEqual(["Asha Verma"]);
    expect(await names("?show=due")).toEqual(["Bina Verma"]);
    await request(app).post("/api/v1/students/deactivate").set(auth(s.token)).send({ ids: [bina.id], reason: "Moved away", duesReason: "Will pay later" });
    expect(await names("?show=left")).toEqual(["Bina Verma"]);
    const data = await list(s.token);
    expect(data.summary).toMatchObject({ total: NEW_TOTAL * 2, paid: NEW_TOTAL, due: NEW_TOTAL, today: NEW_TOTAL });
  });

  it("refuses a class that is not the school's", async () => {
    const s = await feeSchool();
    const res = await get(s.token, `/students?classId=${new Types.ObjectId()}`);
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("CLASS_NOT_FOUND");
  });
});

describe("a student's fees", () => {
  it("show every fee with its date and state, the school's name and the discount for paying at once", async () => {
    const s = await feeSchool();
    await put(s.token, `/structure/${s.c1}/full-pay`, { percent: 10, lastDay: day(5) });
    const asha = await admit(s.token, s.c1, "Asha");
    const a = await account(s.token, asha.id);
    expect(a.student).toMatchObject({ name: "Asha Verma", admissionNumber: asha.admissionNumber, classLabel: "Class 1", status: "active" });
    expect(a.school.name).toBe("Sunrise Public School");
    expect(a.year).toMatchObject({ name: "2026-2027", status: "active" });
    expect(lineNames(a)).toEqual(["Admission fee", "Caution money", "Instalment 1 of 4", "Instalment 2 of 4", "Instalment 3 of 4", "Exam fee", "Instalment 4 of 4"]);
    expect(line(a, "Instalment 1 of 4")).toMatchObject({ kind: "yearly", dueDate: DUE_DAYS[0], amount: 5000, due: 5000, status: "late" });
    expect(line(a, "Exam fee")).toMatchObject({ status: "upcoming" });
    expect(a.totals).toEqual({ total: NEW_TOTAL, discount: 0, paid: 0, moved: 0, due: NEW_TOTAL, dueNow: 17000, late: 17000, refunded: 0, received: 0, advance: 0, pending: 0 });
    expect(a.onceOffer).toMatchObject({ percent: 10, off: 2000, pay: 18000, lastDay: day(5) });
    expect(a.optional).toEqual([expect.objectContaining({ itemId: s.itemId("Uniform"), name: "Uniform", amount: 1500, chosen: false })]);
    expect(a.payments).toEqual([]);
    // Reading again changes nothing.
    expect((await account(s.token, asha.id)).lines.map((l) => l.id)).toEqual(a.lines.map((l) => l.id));
    expect(await FeeAccount.countDocuments({ tenantId: s.tenantId })).toBe(1);
  });

  it("follow a change of the class's fees where nothing is paid or passed", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    await account(s.token, asha.id);
    await fromTheStart(s.tenantId);
    await pay(s.token, asha.id, 7000); // the admission fees (due first)
    const items = (await get(s.token, "/structure")).body.data.classes[0].items as { id: string; name: string }[];
    const tuition = items.find((i) => i.name === "Tuition fee")!.id;
    await put(s.token, `/structure/${s.c1}/items/${tuition}`, { name: "Tuition fee", group: "yearly", amount: 24000 });
    const a = await account(s.token, asha.id);
    // The two instalments whose days passed stay; the 14,000 left of the new fee is on the two to come.
    expect(a.lines.filter((l) => l.kind === "yearly").map((l) => l.amount)).toEqual([5000, 5000, 7000, 7000]);
    expect(a.totals).toMatchObject({ total: NEW_TOTAL + 4000, paid: 7000 });
  });

  it("move with the student to another class, keeping what was paid", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c2, "Asha");
    expect((await account(s.token, asha.id)).totals.total).toBe(0);
    await Enrolment.updateOne({ tenantId: s.tenantId, studentId: asha.id }, { $set: { classId: new Types.ObjectId(s.c1) } });
    const a = await account(s.token, asha.id);
    expect(a.totals.total).toBe(NEW_TOTAL);
    expect(a.student.classLabel).toBe("Class 1");
  });

  it("are not found for someone who is not a student of the school", async () => {
    const s = await feeSchool();
    const res = await get(s.token, `/students/${new Types.ObjectId()}`);
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("STUDENT_NOT_FOUND");
    expect((await get(s.token, "/students/not-an-id")).status).toBe(400);
  });
});

describe("taking a payment", () => {
  it("settles the oldest fee first, part payments too, and numbers the receipts", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const first = await pay(s.token, asha.id, 9000, { mode: "upi", reference: "UPI-1", note: "At the counter" });
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    const a = first.body.data.account as Account;
    expect(first.body.data.receiptId).toBe(a.payments[0].id);
    expect(a.payments[0]).toMatchObject({ number: "2026-2027/0001", mode: "upi", reference: "UPI-1", amount: 9000, off: 0, status: "valid", receivedBy: "Asha Verma" });
    expect(a.payments[0].lines).toEqual([
      { name: "Admission fee", amount: 5000, off: 0, fromAdvance: false, left: 0 },
      { name: "Caution money", amount: 2000, off: 0, fromAdvance: false, left: 0 },
      { name: "Instalment 1 of 4", amount: 2000, off: 0, fromAdvance: false, left: 3000 },
    ]);
    expect(line(a, "Instalment 1 of 4")).toMatchObject({ paid: 2000, due: 3000, status: "late" });
    expect(a.totals).toMatchObject({ paid: 9000, due: NEW_TOTAL - 9000 });
    const second = await pay(s.token, asha.id, 100.5);
    expect(second.body.data.account.payments.map((p: { number: string }) => p.number)).toEqual(["2026-2027/0001", "2026-2027/0002"]);
  });

  it("says what is wrong, and takes nothing", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    expect(message(await pay(s.token, asha.id, NEW_TOTAL + 1))).toBe("The amount is more than the ₹27,600 still to pay");
    expect(message(await pay(s.token, asha.id, 0))).toBe("Enter an amount above 0");
    expect(message(await pay(s.token, asha.id, 100, { paidOn: day(1) }))).toBe("The date cannot be in the future");
    expect(message(await pay(s.token, asha.id, 100, { paidOn: day(-600) }))).toBe("Choose a day nearer to 2026-2027");
    expect(message(await pay(s.token, asha.id, 100, { mode: "cheque" }))).toBe("Enter the cheque number");
    expect(message(await pay(s.token, asha.id, 100, { mode: "dd" }))).toBe("Enter the demand draft number");
    expect(message(await pay(s.token, asha.id, 100, { mode: "barter" }))).toBe("Choose how it was paid");
    expect((await account(s.token, asha.id)).payments).toEqual([]);
  });

  it("gives the discount when the whole yearly fee is paid at once, by the last day", async () => {
    const s = await feeSchool();
    await put(s.token, `/structure/${s.c1}/full-pay`, { percent: 10, lastDay: day(5) });
    const asha = await admit(s.token, s.c1, "Asha");
    expect(message(await pay(s.token, asha.id, 17000, { once: true }))).toBe("To get the discount pay at least ₹18,000");
    const res = await pay(s.token, asha.id, 18000, { once: true });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const a = res.body.data.account as Account;
    expect(a.totals).toMatchObject({ discount: 2000, paid: 18000, total: NEW_TOTAL - 2000, due: 7600 });
    expect(a.payments[0]).toMatchObject({ amount: 18000, off: 2000 });
    expect(a.lines.filter((l) => l.kind === "yearly").map((l) => l.status)).toEqual(["paid", "paid", "paid", "paid"]);
    expect(a.onceOffer).toBeNull();
    // After the last day there is no discount.
    const bina = await admit(s.token, s.c1, "Bina");
    expect(message(await pay(s.token, bina.id, 18000, { once: true, paidOn: day(6) }))).toBe("The date cannot be in the future");
    await put(s.token, `/structure/${s.c1}/full-pay`, { percent: 10, lastDay: day(-1) });
    expect((await pay(s.token, bina.id, 18000, { once: true })).body.code).toBe("NO_FULL_PAY_DISCOUNT");
  });

  it("can be cancelled with a reason: the receipt stays, the money is due again, and the number is not used again", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const taken = await pay(s.token, asha.id, 7000);
    const id = taken.body.data.receiptId as string;
    expect(message(await post(s.token, `/students/${asha.id}/payments/${id}/cancel`, { reason: " " }))).toBe("Say why it is cancelled");
    const res = await post(s.token, `/students/${asha.id}/payments/${id}/cancel`, { reason: "Typed the wrong student" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const a = res.body.data as Account;
    expect(a.payments[0]).toMatchObject({ status: "cancelled", cancelled: { reason: "Typed the wrong student", by: "Asha Verma" } });
    expect(a.totals).toMatchObject({ paid: 0, due: NEW_TOTAL });
    const again = await post(s.token, `/students/${asha.id}/payments/${id}/cancel`, { reason: "Again" });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("FEE_RECEIPT_CANCELLED");
    expect((await post(s.token, `/students/${asha.id}/payments/${new Types.ObjectId()}/cancel`, { reason: "No such" })).body.code).toBe("FEE_RECEIPT_NOT_FOUND");
    expect((await pay(s.token, asha.id, 100)).body.data.account.payments[1].number).toBe("2026-2027/0002");
    expect((await list(s.token)).summary).toMatchObject({ paid: 100, today: 100 });
  });

  it("takes two payments made at the same moment only up to what is due", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    await account(s.token, asha.id);
    const both = await Promise.all([pay(s.token, asha.id, NEW_TOTAL), pay(s.token, asha.id, NEW_TOTAL)]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 400]);
    expect((await account(s.token, asha.id)).totals).toMatchObject({ paid: NEW_TOTAL, due: 0 });
  });
});

describe("changing a student's fees", () => {
  it("marks students old or new: an old student is not asked the admission fees", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const bina = await admit(s.token, s.c1, "Bina");
    await account(s.token, bina.id);
    await pay(s.token, bina.id, 5000); // Bina's admission fee is paid
    const res = await put(s.token, "/students/type", { studentIds: [asha.id, bina.id], type: "old" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toEqual({ changed: 2 });
    const a = await account(s.token, asha.id);
    expect(a).toMatchObject({ type: "old", totals: expect.objectContaining({ total: OLD_TOTAL }) });
    expect(lineNames(a)).not.toContain("Admission fee");
    // What is paid stays.
    const b = await account(s.token, bina.id);
    expect(lineNames(b)).toContain("Admission fee");
    expect(lineNames(b)).not.toContain("Caution money");
    await put(s.token, "/students/type", { studentIds: [asha.id], type: "new" });
    expect((await account(s.token, asha.id)).totals.total).toBe(NEW_TOTAL);
    expect((await put(s.token, "/students/type", { studentIds: [], type: "old" })).status).toBe(400);
    expect((await put(s.token, "/students/type", { studentIds: [new Types.ObjectId().toString()], type: "old" })).body.code).toBe("STUDENT_NOT_FOUND");
  });

  it("adds and removes the fees only some students take", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const uniform = s.itemId("Uniform");
    const on = await put(s.token, `/students/${asha.id}/optional`, { itemIds: [uniform] });
    expect(on.status, JSON.stringify(on.body)).toBe(200);
    expect(on.body.data.totals.total).toBe(NEW_TOTAL + 1500);
    expect(on.body.data.optional[0]).toMatchObject({ chosen: true, locked: false });
    expect((await put(s.token, `/students/${asha.id}/optional`, { itemIds: [] })).body.data.totals.total).toBe(NEW_TOTAL);
    expect(message(await put(s.token, `/students/${asha.id}/optional`, { itemIds: [s.itemId("Caution money")] }))).toBe("Choose from this class's optional fees");
    await put(s.token, `/students/${asha.id}/optional`, { itemIds: [uniform] });
    await pay(s.token, asha.id, NEW_TOTAL + 1500);
    expect(message(await put(s.token, `/students/${asha.id}/optional`, { itemIds: [] }))).toBe("Uniform has money paid on it, so it stays");
  });

  it("gives a discount with a reason, never more than is still to pay", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const url = `/students/${asha.id}/discount`;
    expect(message(await put(s.token, url, { mode: "percent", value: 10, reason: "" }))).toBe("Say why the concession is given");
    expect(message(await put(s.token, url, { mode: "percent", value: 101, reason: "Sibling" }))).toBe("A percentage cannot be more than 100");
    expect(message(await put(s.token, url, { mode: "amount", value: 20001, reason: "Sibling" }))).toBe("Discount cannot be more than the ₹20,000 still to pay");
    const res = await put(s.token, url, { mode: "percent", value: 10, reason: "Sibling" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.discount).toMatchObject({ mode: "percent", value: 10, reason: "Sibling", amount: 2000, by: "Asha Verma" });
    expect(res.body.data.totals).toMatchObject({ total: NEW_TOTAL - 2000, discount: 2000, due: NEW_TOTAL - 2000 });
    const gone = await del(s.token, url);
    expect(gone.body.data).toMatchObject({ discount: null, totals: expect.objectContaining({ total: NEW_TOTAL }) });
  });

  it("gives a percent of what is left to pay, fixed on the day it is given (2026-12-07, owner)", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const paidUp = (await pay(s.token, asha.id, 17000)).body.data.account as Account; // the admission fees first, then the oldest fees
    const left = paidUp.lines.filter((l) => l.kind === "yearly").reduce((sum, l) => sum + l.due, 0);
    expect(left).toBeLessThan(20000);
    const url = `/students/${asha.id}/discount`;
    const res = await put(s.token, url, { mode: "percent", value: 10, on: "left", reason: "Sibling" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.discount).toMatchObject({ mode: "percent", value: 10, on: "left", of: left, amount: Math.round(left / 10) });
    // Paying more does not shrink it.
    const after = (await pay(s.token, asha.id, 2000)).body.data.account as Account;
    expect(after.discount).toMatchObject({ amount: Math.round(left / 10) });
    const whole = await put(s.token, url, { mode: "percent", value: 10, reason: "Sibling" });
    expect(whole.body.data.discount).toMatchObject({ on: "total", of: null, amount: 2000 });
  });

  it("lets the school write the student's own fees, which a change of the class then leaves alone", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    await pay(s.token, asha.id, 5000); // admission fee
    const before = await account(s.token, asha.id);
    const admission = line(before, "Admission fee");
    const url = `/students/${asha.id}/lines`;
    expect(message(await put(s.token, url, { lines: [{ name: "Fee", dueDate: day(10), amount: 100 }] }))).toBe("Admission fee has money paid on it, so it stays");
    expect(message(await put(s.token, url, { lines: [{ id: admission.id, name: "Admission fee", dueDate: admission.dueDate, amount: 4000 }] }))).toBe("Money is paid on this fee, so it cannot be changed");
    expect(message(await put(s.token, url, { lines: [{ name: "Fee", dueDate: day(900), amount: 100 }] }))).toBe("Choose a day in 2026-2027");
    const res = await put(s.token, url, {
      lines: [
        { id: admission.id, name: "Admission fee", dueDate: admission.dueDate, amount: 5000 },
        { name: "Yearly fee (agreed)", dueDate: day(10), amount: 12000 },
      ],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ custom: true, totals: expect.objectContaining({ total: 17000, paid: 5000 }) });
    await post(s.token, `/structure/${s.c1}/items`, { name: "Lab fee", group: "separate", amount: 400, dueDate: day(40) });
    expect((await account(s.token, asha.id)).totals.total).toBe(17000);
    // Back to the class's fees: refused while money is on a fee written for them only.
    await pay(s.token, asha.id, 1000);
    expect((await del(s.token, url)).body.code).toBe("FEE_OWN_LINE_PAID");
  });

  // 2026-12-27 (owner): a part-paid instalment keeps only what is paid on it; its rest is placed again with the unpaid ones.
  it("lets the school choose how one student pays the yearly fee; a part paid keeps what is on it and the total does not change", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    await pay(s.token, asha.id, 9000); // admission fees, then ₹2,000 of instalment 1
    const before = await account(s.token, asha.id);
    const left = before.lines.filter((l) => l.kind === "yearly").reduce((sum, l) => sum + l.amount - l.paid, 0);
    const url = `/students/${asha.id}/plan`;
    expect(message(await put(s.token, url, { type: "once", instalments: [{ dueDate: day(60), amount: left - 1 }] }))).toMatch(/^The instalments add up to/);
    expect(message(await put(s.token, url, { type: "once", instalments: [{ dueDate: day(900), amount: left }] }))).toBe("Choose a day in 2026-2027");
    const res = await put(s.token, url, { type: "once", instalments: [{ dueDate: day(60), amount: left }] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const after = res.body.data as Account;
    expect(after).toMatchObject({ custom: true, totals: expect.objectContaining({ total: before.totals.total, paid: 9000 }) });
    expect(after.lines.filter((l) => l.kind === "yearly").map((l) => [l.name, l.paid])).toEqual([
      ["Instalment 1 of 2", 2000],
      ["Instalment 2 of 2", 0],
    ]);
    // A change of the class's fees leaves the student's own way alone.
    await post(s.token, `/structure/${s.c1}/items`, { name: "Lab fee", group: "separate", amount: 400, dueDate: day(40) });
    expect((await account(s.token, asha.id)).totals.total).toBe(before.totals.total);
  });

  it("brings the class's fees back when none of their own is paid", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    await put(s.token, `/students/${asha.id}/lines`, { lines: [{ name: "One fee", dueDate: day(10), amount: 100 }] });
    const res = await del(s.token, `/students/${asha.id}/lines`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ custom: false, totals: expect.objectContaining({ total: NEW_TOTAL }) });
  });
});

describe("a student who leaves", () => {
  it("is asked what the school decides, and money given back is written down", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    await pay(s.token, asha.id, 12000);
    await request(app).post("/api/v1/students/deactivate").set(auth(s.token)).send({ ids: [asha.id], reason: "Moved away", duesReason: "Will pay later" });
    const url = `/students/${asha.id}`;
    expect((await account(s.token, asha.id)).student.status).toBe("inactive");
    expect(message(await post(s.token, `${url}/settle`, { total: 11000, note: "Left in July" }))).toBe("The total cannot be less than the ₹12,000 already paid");
    expect(message(await post(s.token, `${url}/settle`, { total: 14000, note: "" }))).toBe("Say why");
    const settled = await post(s.token, `${url}/settle`, { total: 14000, note: "Left in July" });
    expect(settled.status, JSON.stringify(settled.body)).toBe(200);
    expect(settled.body.data).toMatchObject({ settlement: { total: 14000, note: "Left in July" }, totals: expect.objectContaining({ total: 14000, paid: 12000, due: 2000 }) });
    expect(lineNames(settled.body.data)).toContain("Final settlement");
    // Caution money back.
    expect(message(await post(s.token, `${url}/refunds`, { amount: 13000, paidOn: day(0), mode: "cash", note: "Caution money" }))).toBe("Only ₹2,000 can be given back: the caution money paid and any advance");
    const refunded = await post(s.token, `${url}/refunds`, { amount: 2000, paidOn: day(0), mode: "cash", note: "Caution money" });
    expect(refunded.status, JSON.stringify(refunded.body)).toBe(201);
    expect(refunded.body.data.totals).toMatchObject({ refunded: 2000, paid: 12000 });
    // The receipt that money came from cannot be cancelled while it is given back.
    // Only caution money and an advance go back by a return (QA 2026-12-12): the tuition and the rest of what was paid do not.
    expect(message(await post(s.token, `${url}/refunds`, { amount: 1, paidOn: day(0), mode: "cash", note: "Rest" }))).toBe("Only ₹0 can be given back: the caution money paid and any advance");
    const receipt = refunded.body.data.payments[0].id;
    expect((await post(s.token, `${url}/payments/${receipt}/cancel`, { reason: "Wrong" })).body.code).toBe("REFUNDS_NEED_THIS_MONEY");
    const refunds = (await account(s.token, asha.id)).refunds;
    for (const r of refunds) expect((await post(s.token, `${url}/refunds/${r.id}/cancel`, { reason: "Not given" })).status).toBe(200);
    expect((await post(s.token, `${url}/payments/${receipt}/cancel`, { reason: "Wrong" })).status).toBe(200);
  });
});

describe("another year", () => {
  /** The next year made and switched on, with Asha in it (Class 1) and Bina leaving behind a due. */
  async function afterTheYear() {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const next = await request(app).post("/api/v1/academics/academic-years").set(auth(s.token)).send({ name: "2027-2028", startDate: day(201), endDate: day(560) });
    expect(next.status, JSON.stringify(next.body)).toBe(201);
    await Enrolment.create({ tenantId: s.tenantId, studentId: asha.id, academicYearId: next.body.data.id, classId: s.c1, sectionId: null, enrolledAt: new Date() });
    const switched = await request(app).post(`/api/v1/academics/academic-years/${next.body.data.id}/activate`).set(auth(s.token));
    expect(switched.status, JSON.stringify(switched.body)).toBe(200);
    return { ...s, asha, nextId: next.body.data.id as string };
  }

  // 2026-12-27 (owner, choice A): last year's dues move into this year as "Previous year's due", the earlier year keeps them as moved.
  // 2026-12-30 (owner): the class asks the same fees again in the new year, here of a student who was here before.
  it("brings last year's dues into this year, even of a student whose fees nobody had opened", async () => {
    const s = await afterTheYear();
    const due = NEW_TOTAL + OLD_TOTAL;
    const data = await list(s.token, "?q=Asha");
    expect(data.summary).toMatchObject({ previousDue: 0, due });
    expect(data.items[0]).toMatchObject({ studentId: s.asha.id, previousDue: 0, due });
    const now = await account(s.token, s.asha.id);
    expect(now.year.name).toBe("2027-2028");
    expect(now.lines.filter((l) => l.kind === "previous")).toEqual([expect.objectContaining({ name: "Previous year's due (2026-2027)", amount: NEW_TOTAL })]);
    expect(now.lines.filter((l) => l.kind !== "previous").reduce((sum, l) => sum + l.amount, 0)).toBe(OLD_TOTAL);
    expect(now.years).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: s.yearId, name: "2026-2027", due: 0 }), expect.objectContaining({ id: s.nextId, name: "2027-2028", due })])
    );
    // A student who was here last year is an old one.
    expect(now.type).toBe("old");
  });

  it("lets last year's dues be paid there before they move, and changes nothing else of it", async () => {
    const s = await afterTheYear();
    const old = await account(s.token, s.asha.id, `?yearId=${s.yearId}`);
    expect(old.year).toMatchObject({ name: "2026-2027", status: "closed" });
    const res = await pay(s.token, s.asha.id, 5000, { yearId: s.yearId });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.account.payments[0].number).toBe("2026-2027/0001");
    // The school's list moves what is still owed into this year (2026-12-27, owner).
    expect((await list(s.token)).summary).toMatchObject({ previousDue: 0, due: NEW_TOTAL - 5000 + OLD_TOTAL, today: 5000 });
    const header = { ...auth(s.token), "X-Academic-Year": s.yearId };
    const written = await request(app).put(`/api/v1/fees/students/${s.asha.id}/discount`).set(header).send({ mode: "percent", value: 5, reason: "Sibling" });
    expect(written.body.code).toBe("YEAR_READ_ONLY");
    const read = await request(app).get("/api/v1/fees/students").set(header);
    expect(read.body.data.year.name).toBe("2026-2027");
    expect(read.body.data.summary.paid).toBe(5000);
  });
});

describe("an earlier day (2026-12-07, owner: the accountant enters only today, the school admin any day)", () => {
  const written = (iso: string) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;
  const PAST = "Only the school admin or the principal can choose an earlier day";
  it("refuses an earlier day from the accountant for a payment, money given back and an upload, and takes today", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const accountant = await addColleague(s.tenantId, "accountant");
    expect(message(await pay(accountant, asha.id, 100, { paidOn: day(-1) }))).toBe(PAST);
    expect((await pay(accountant, asha.id, 100)).status).toBe(201);
    expect(message(await post(accountant, `/students/${asha.id}/refunds`, { amount: 10, paidOn: day(-2), mode: "cash", note: "Back" }))).toBe(PAST);
    const row = (paidOn: string) => ({ row: 2, admissionNumber: asha.admissionNumber, amount: "50", paidOn: written(paidOn), mode: "cash", reference: "", note: "" });
    expect((await post(accountant, "/collection/import", { rows: [row(day(-3))] })).body.data).toMatchObject({ added: 0, failed: [{ row: 2, message: PAST }] });
    expect((await post(accountant, "/collection/import", { rows: [row(day(0))] })).body.data).toMatchObject({ added: 1 });
    expect((await account(s.token, asha.id)).totals.paid).toBe(150);
  });

  it("lets the accountant choose one once the school gives them that box", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const accountant = await addColleague(s.tenantId, "accountant");
    const given = await request(app).put("/api/v1/permissions/accountant").set(auth(s.token)).send({ permissions: ["students.view", "fees.backdate"] });
    expect(given.status, JSON.stringify(given.body)).toBe(200);
    expect((await pay(accountant, asha.id, 100, { paidOn: day(-1) })).status).toBe(201);
  });

  it("lets the school admin and the principal choose an earlier day", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    expect((await pay(s.token, asha.id, 100, { paidOn: day(-10) })).status).toBe(201);
    const principal = await addColleague(s.tenantId, "principal");
    // (A return is of an advance or caution money only.)
    expect((await pay(principal, asha.id, 27600, { paidOn: day(-5), advance: true })).status).toBe(201);
    expect((await post(s.token, `/students/${asha.id}/refunds`, { amount: 10, paidOn: day(-1), mode: "cash", note: "Back" })).status).toBe(201);
  });
});

describe("who may", () => {
  it("lets the accountant do everything with fees, someone who only takes payments take them, and nobody else", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const accountant = await addColleague(s.tenantId, "accountant");
    expect((await get(accountant, "/students")).status).toBe(200);
    expect((await put(accountant, `/students/${asha.id}/discount`, { mode: "percent", value: 5, reason: "Sibling" })).status).toBe(200);

    const reception = await addColleague(s.tenantId, "management");
    expect((await get(reception, "/students")).status).toBe(403);
    await request(app).put("/api/v1/permissions/management").set(auth(s.token)).send({ permissions: ["fees.view"] });
    expect((await get(reception, "/students")).status).toBe(403);
    await request(app).put("/api/v1/permissions/management").set(auth(s.token)).send({ permissions: ["fees.collect"] });
    expect((await get(reception, "/students")).status).toBe(200);
    expect((await get(reception, `/students/${asha.id}`)).status).toBe(200);
    const taken = await pay(reception, asha.id, 100);
    expect(taken.status, JSON.stringify(taken.body)).toBe(201);
    for (const refused of [
      await put(reception, `/students/${asha.id}/discount`, { mode: "percent", value: 5, reason: "x y z" }),
      await put(reception, "/students/type", { studentIds: [asha.id], type: "old" }),
      await post(reception, `/students/${asha.id}/payments/${taken.body.data.receiptId}/cancel`, { reason: "Wrong" }),
      await post(reception, `/students/${asha.id}/settle`, { total: 100, note: "Left" }),
    ])
      expect(refused.status).toBe(403);

    const teacher = await addColleague(s.tenantId, "teacher");
    expect((await get(teacher, "/students")).status).toBe(403);
    expect((await request(app).get("/api/v1/fees/students")).status).toBe(401);
  });
});
