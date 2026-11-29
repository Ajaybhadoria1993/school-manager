import { describe, expect, it } from "vitest";
import { Types } from "mongoose";
import { account, addFee, admit, auth, day, DUE_DAYS, feeSchool, get, NEW_TOTAL, OLD_TOTAL, pay, post, put } from "../../../test/fees";
import request from "supertest";
import app from "../../../app";
import { FeeStructure } from "../models/FeeStructure";

/** A class's fees can ask a new student and an old one different amounts, and a student is admitted as one of the two (docs/fees.md). */

interface Item {
  id: string;
  name: string;
  amount: number;
  oldAmount: number;
}
interface Klass {
  items: Item[];
  totals: { yearly: number; oldYearly: number; newStudent: number; existingStudent: number };
  plan: { instalments: { dueDate: string; amount: number; oldAmount: number }[] } | null;
  fullPay: { off: number; oldOff: number; newStudent: number; existingStudent: number } | null;
}
const classOf = async (token: string, classId: string): Promise<Klass> => (await get(token, "/structure")).body.data.classes.find((c: { id: string }) => c.id === classId);
const change = (token: string, classId: string, item: Item, body: object) =>
  put(token, `/structure/${classId}/items/${item.id}`, { name: item.name, group: "yearly", amount: item.amount, ...body });
const itemNamed = async (token: string, classId: string, name: string) => (await classOf(token, classId)).items.find((i) => i.name === name)!;
const brief = (lines: { name: string; amount: number }[]) => lines.map((l) => [l.name, l.amount]);

describe("the fees of a class for new and old students", () => {
  it("keeps one amount for each: unsaid, old pays the same, and nothing at admission", async () => {
    const s = await feeSchool();
    const c = await classOf(s.token, s.c1);
    expect(c.items.map((i) => [i.name, i.amount, i.oldAmount])).toEqual([
      ["Tuition fee", 20000, 20000],
      ["Exam fee", 600, 600],
      ["Uniform", 1500, 1500],
      ["Admission fee", 5000, 0],
      ["Caution money", 2000, 0],
    ]);
    expect(c.totals).toMatchObject({ yearly: 20000, oldYearly: 20000, newStudent: NEW_TOTAL, existingStudent: OLD_TOTAL });
  });

  it("takes an old amount, shows both totals, both discounts and both amounts of every instalment", async () => {
    const s = await feeSchool();
    const tuition = await itemNamed(s.token, s.c1, "Tuition fee");
    expect((await change(s.token, s.c1, tuition, { oldAmount: 16000 })).status).toBe(200);
    expect((await put(s.token, `/structure/${s.c1}/full-pay`, { percent: 10, lastDay: day(60) })).status).toBe(200);
    const c = await classOf(s.token, s.c1);
    expect(c.totals).toMatchObject({ yearly: 20000, oldYearly: 16000, newStudent: NEW_TOTAL, existingStudent: OLD_TOTAL - 4000 });
    expect(c.plan!.instalments.map((i) => [i.amount, i.oldAmount])).toEqual(DUE_DAYS.map(() => [5000, 4000]));
    expect(c.fullPay).toMatchObject({ off: 2000, oldOff: 1600, newStudent: NEW_TOTAL - 2000, existingStudent: OLD_TOTAL - 4000 - 1600 });
  });

  it("lets a fee be for one kind of student only, but not for neither", async () => {
    const s = await feeSchool();
    await addFee(s.token, s.c1, { name: "Re-registration", group: "admission", amount: 0, oldAmount: 500 });
    expect((await itemNamed(s.token, s.c1, "Re-registration")).oldAmount).toBe(500);
    const nobody = await post(s.token, `/structure/${s.c1}/items`, { name: "Nothing", group: "separate", amount: 0, oldAmount: 0, dueDate: day(10) });
    expect(nobody.status).toBe(400);
    expect(nobody.body.details).toContainEqual({ path: "amount", message: "Enter an amount above 0" });
    const minus = await post(s.token, `/structure/${s.c1}/items`, { name: "Minus", group: "yearly", amount: 100, oldAmount: -1 });
    expect(minus.body.details).toContainEqual({ path: "oldAmount", message: "Enter 0 or more" });
  });

  it("reads a fee saved before there were two amounts as the same for old students, nothing at admission", async () => {
    const s = await feeSchool();
    await FeeStructure.collection.updateMany({ tenantId: new Types.ObjectId(s.tenantId) }, { $unset: { "items.$[].oldAmount": "" } });
    expect((await classOf(s.token, s.c1)).totals).toMatchObject({ newStudent: NEW_TOTAL, existingStudent: OLD_TOTAL, oldYearly: 20000 });
  });

  it("copies both amounts to another class", async () => {
    const s = await feeSchool();
    await change(s.token, s.c1, await itemNamed(s.token, s.c1, "Tuition fee"), { oldAmount: 16000 });
    expect((await post(s.token, `/structure/${s.c1}/copy`, { toClassIds: [s.c2] })).status).toBe(200);
    expect((await classOf(s.token, s.c2)).totals).toMatchObject({ yearly: 20000, oldYearly: 16000 });
  });
});

describe("a student's fees, new or old", () => {
  async function school() {
    const s = await feeSchool();
    await change(s.token, s.c1, await itemNamed(s.token, s.c1, "Tuition fee"), { oldAmount: 16000 });
    await put(s.token, `/structure/${s.c1}/items/${(await itemNamed(s.token, s.c1, "Uniform")).id}`, { name: "Uniform", group: "separate", amount: 1500, oldAmount: 0, dueDate: day(60), optional: true });
    return s;
  }

  it("is new unless the school says old while adding the student, and then asks the old amounts", async () => {
    const s = await school();
    const fresh = await admit(s.token, s.c1, "Asha");
    const before = await admit(s.token, s.c1, "Bina", day(-140), { studentType: "old" });
    const a = await account(s.token, fresh.id);
    expect(a.type).toBe("new");
    expect(a.totals.total).toBe(NEW_TOTAL);
    const b = await account(s.token, before.id);
    expect(b.type).toBe("old");
    expect(brief(b.lines)).toEqual([
      ["Instalment 1 of 4", 4000],
      ["Instalment 2 of 4", 4000],
      ["Instalment 3 of 4", 4000],
      ["Exam fee", 600],
      ["Instalment 4 of 4", 4000],
    ]);
    // The uniform is not offered to an old student: it asks nothing of them.
    expect(a.optional.map((o) => [o.name, o.amount])).toEqual([["Uniform", 1500]]);
    expect(b.optional).toEqual([]);
  });

  it("refuses a word that is neither new nor old", async () => {
    const s = await school();
    const res = await request(app).post("/api/v1/students").set(auth(s.token)).send({ studentType: "returning", classId: s.c1 });
    expect(res.status).toBe(400);
    expect(res.body.details).toContainEqual({ path: "studentType", message: "Choose new or old" });
  });

  it("works every unpaid fee out again when the school changes new to old, and keeps what money is on", async () => {
    const s = await school();
    const child = await admit(s.token, s.c1, "Charu");
    // As if the account had been there from the first day, then the oldest fee (the admission fee) is paid.
    await account(s.token, child.id);
    expect((await pay(s.token, child.id, 5000)).status).toBe(201);
    expect((await put(s.token, "/students/type", { studentIds: [child.id], type: "old" })).status).toBe(200);
    const a = await account(s.token, child.id);
    expect(brief(a.lines)).toEqual([
      ["Admission fee", 5000],
      ["Instalment 1 of 4", 4000],
      ["Instalment 2 of 4", 4000],
      ["Instalment 3 of 4", 4000],
      ["Exam fee", 600],
      ["Instalment 4 of 4", 4000],
    ]);
    expect(a.totals.paid).toBe(5000);
    expect((await put(s.token, "/students/type", { studentIds: [child.id], type: "new" })).status).toBe(200);
    expect((await account(s.token, child.id)).totals.total).toBe(NEW_TOTAL);
  });

  it("never asks the yearly fee twice of a student changed after part of it was paid", async () => {
    const s = await school();
    const child = await admit(s.token, s.c1, "Divya");
    await account(s.token, child.id);
    // Admission 5,000 + caution 2,000 + the first instalment of 5,000.
    expect((await pay(s.token, child.id, 12000)).status).toBe(201);
    await put(s.token, "/students/type", { studentIds: [child.id], type: "old" });
    const yearly = (await account(s.token, child.id)).lines.filter((l) => l.kind === "yearly");
    expect(yearly.reduce((sum, l) => sum + l.amount, 0)).toBe(16000);
    expect(yearly[0]).toMatchObject({ amount: 5000, paid: 5000 });
  });
});
