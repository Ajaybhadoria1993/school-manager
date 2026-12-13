import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { addColleague, createSchool } from "../../../test/schools";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { FeeStructure } from "../models/FeeStructure";

/**
 * Fee structure (docs/fees.md): each class's yearly fee and the instalments it is paid in, the fees with a due date of their own, the fees
 * paid at admission, the discount for paying the yearly fee at once, copying to other classes, and the school's fee reminder.
 */
const api = "/api/v1/fees";
const academics = "/api/v1/academics";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const get = (token: string, path: string) => request(app).get(`${api}${path}`).set(auth(token));
const post = (token: string, path: string, body: object = {}) => request(app).post(`${api}${path}`).set(auth(token)).send(body);
const put = (token: string, path: string, body: object) => request(app).put(`${api}${path}`).set(auth(token)).send(body);
const del = (token: string, path: string) => request(app).delete(`${api}${path}`).set(auth(token));
const details = (res: request.Response) => res.body.details as { path: string; message: string }[];

type Item = { id: string; name: string; group: string; amount: number; dueDate: string | null; optional: boolean; refundable: boolean; sectionId: string };
type Section = { id: string; name: string; kind: string };
type Instalment = { dueDate: string; amount: number };
type ClassFees = {
  id: string;
  name: string;
  items: Item[];
  totals: { yearly: number; newStudent: number; existingStudent: number; optional: number; refundable: number };
  plan: { type: string; instalments: Instalment[]; total: number; matches: boolean } | null;
  fullPay: { percent: number; lastDay: string; itemIds: string[]; itemNames: string[]; off: number; yearly: number; newStudent: number; existingStudent: number } | null;
  updatedAt: string | null;
  updatedBy: string | null;
};

/** A school with its running year (April to March) and three classes. */
async function school(name = "Sunrise Public School") {
  const s = await createSchool(name);
  await request(app).post(`${academics}/academic-years/initial`).set(auth(s.token)).send({ name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31" });
  const klass = async (className: string) => (await request(app).post(`${academics}/classes`).set(auth(s.token)).send({ name: className, capacity: 100, sectionCount: 0 })).body.data.id as string;
  return { ...s, c1: await klass("Class 1"), c2: await klass("Class 2"), c3: await klass("Class 3") };
}

const classes = async (token: string) => (await get(token, "/structure")).body.data.classes as ClassFees[];
const classOf = async (token: string, id: string) => (await classes(token)).find((c) => c.id === id)!;
const add = (token: string, classId: string, body: object) => post(token, `/structure/${classId}/items`, body);
const plan = (token: string, classId: string, body: object) => put(token, `/structure/${classId}/plan`, body);
const discount = (token: string, classId: string, body: object) => put(token, `/structure/${classId}/full-pay`, body);
const item = (c: ClassFees, name: string) => c.items.find((i) => i.name === name)!;
const TUITION = { name: "Tuition fee", group: "yearly", amount: 17000 };
const quarters = (...amounts: number[]) => ["2026-04-10", "2026-07-10", "2026-10-10", "2027-01-10"].map((dueDate, i) => ({ dueDate, amount: amounts[i] }));
/** The instalments as the class is sent: old students' amounts beside the new ones (the same, unless said). */
const kept = (amounts: number[], old = amounts) => quarters(...amounts).map((row, i) => ({ ...row, oldAmount: old[i] }));

/** The class of the design: a yearly fee of 20,000, two exam fees and a uniform with dates of their own, two fees at admission. */
async function designClass(token: string, classId: string) {
  for (const body of [
    { name: "Admission fee", group: "admission", amount: 5000 },
    { name: "Caution money", group: "admission", amount: 2000, refundable: true },
    TUITION,
    { name: "Activity fee", group: "yearly", amount: 3000 },
    { name: "Exam fee annual", group: "separate", amount: 600, dueDate: "2027-02-15" },
    { name: "Exam fee half yearly", group: "separate", amount: 600, dueDate: "2026-09-15" },
    { name: "Uniform", group: "separate", amount: 1500, dueDate: "2026-04-10", optional: true },
  ]) {
    const res = await add(token, classId, body);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
  }
  return classOf(token, classId);
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("reading the fee structure", () => {
  it("shows the running session, every class with nothing set, and the usual reminder", async () => {
    const s = await school();
    const res = await get(s.token, "/structure");
    expect(res.status).toBe(200);
    expect(res.body.data.year).toMatchObject({ name: "2026-2027", status: "active", startDate: "2026-04-01", endDate: "2027-03-31" });
    expect(res.body.data.classes.map((c: ClassFees) => c.name)).toEqual(["Class 1", "Class 2", "Class 3"]);
    expect(res.body.data.classes[0]).toMatchObject({ items: [], totals: { yearly: 0, newStudent: 0, existingStudent: 0, optional: 0, refundable: 0 }, plan: null, fullPay: null });
    expect(res.body.data.reminder).toEqual({ beforeDays: 5, everyDays: 7 });
  });

  it("leaves out a class that is inactive, and refuses a fee on it", async () => {
    const s = await school();
    await SchoolClass.updateOne({ _id: s.c3, tenantId: s.tenantId }, { $set: { status: "inactive" } });
    expect((await classes(s.token)).map((c) => c.name)).toEqual(["Class 1", "Class 2"]);
    const res = await add(s.token, s.c3, TUITION);
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("CLASS_NOT_FOUND");
  });

  it("still reads a fee saved before this design", async () => {
    const s = await school();
    const year = await AcademicYear.findOne({ tenantId: s.tenantId, status: "active" }).lean();
    await FeeStructure.collection.insertOne({ tenantId: year!.tenantId, academicYearId: year!._id, classId: (await SchoolClass.findOne({ _id: s.c1, tenantId: s.tenantId }).lean())!._id, items: [{ _id: year!._id, name: "Registration fee", group: "admission", amount: 1500, months: [], refundable: false }], fullPay: null, __v: 0 });
    const c = await classOf(s.token, s.c1);
    expect(c.items).toEqual([expect.objectContaining({ name: "Registration fee", group: "admission", amount: 1500, dueDate: null, optional: false })]);
    expect((await add(s.token, s.c1, TUITION)).status).toBe(201);
  });
});

describe("a class's fees", () => {
  it("are listed as yearly, separate (by due date) and admission, and totalled for a new and an old student", async () => {
    const s = await school();
    const c = await designClass(s.token, s.c1);
    expect(c.items.map((i) => i.name)).toEqual(["Tuition fee", "Activity fee", "Uniform", "Exam fee half yearly", "Exam fee annual", "Admission fee", "Caution money"]);
    expect(item(c, "Tuition fee")).toMatchObject({ group: "yearly", amount: 17000, dueDate: null, optional: false, refundable: false });
    expect(item(c, "Uniform")).toMatchObject({ dueDate: "2026-04-10", optional: true });
    expect(item(c, "Caution money")).toMatchObject({ refundable: true });
    expect(c.totals).toEqual({ yearly: 20000, oldYearly: 20000, newStudent: 28200, existingStudent: 21200, optional: 1500, refundable: 2000 });
    expect((await classOf(s.token, s.c2)).items).toEqual([]);
  });

  it("say what is wrong, in words", async () => {
    const s = await school();
    const bad = await add(s.token, s.c1, { name: "  ", group: "monthly", amount: 0 });
    expect(bad.status).toBe(400);
    expect(details(bad)).toEqual(
      expect.arrayContaining([
        { path: "name", message: "Enter the name of the fee" },
        { path: "group", message: "Choose where the fee belongs" },
        { path: "amount", message: "Enter an amount above 0" },
      ])
    );
    const say = async (body: object) => details(await add(s.token, s.c1, { name: "Fee", amount: 100, ...body }));
    expect(await say({ group: "separate" })).toEqual([{ path: "dueDate", message: "Choose the due date" }]);
    expect((await say({ group: "separate", dueDate: "15 Sep" }))[0]).toMatchObject({ path: "dueDate", message: "Choose a real day" });
    expect(await say({ group: "separate", dueDate: "2027-04-01" })).toEqual([{ path: "dueDate", message: "Choose a day in 2026-2027" }]);
    expect(await say({ group: "yearly", dueDate: "2026-09-15" })).toEqual([{ path: "dueDate", message: "Only a separate fee has its own due date" }]);
    expect(await say({ group: "yearly", optional: true })).toEqual([{ path: "optional", message: "Only a separate fee can be left to the parent" }]);
    expect(await say({ group: "yearly", refundable: true })).toEqual([{ path: "refundable", message: "Only a fee paid at admission can be given back" }]);
    expect(await say({ group: "yearly", amount: 10.555 })).toEqual([{ path: "amount", message: "Use at most two decimals (paise)" }]);
    expect((await say({ group: "yearly", amount: 1_000_001 }))[0].path).toBe("amount");
    expect((await classOf(s.token, s.c1)).items).toEqual([]);
  });

  it("have each name once in a class, however it is typed", async () => {
    const s = await school();
    await add(s.token, s.c1, TUITION);
    const again = await add(s.token, s.c1, { ...TUITION, name: "  tuition   FEE " });
    expect(again.status).toBe(409);
    expect(details(again)).toEqual([{ path: "name", message: "This class already has a fee with this name" }]);
    expect((await add(s.token, s.c2, TUITION)).status).toBe(201);
  });

  it("can be changed and removed", async () => {
    const s = await school();
    const before = await designClass(s.token, s.c1);
    const exam = item(before, "Exam fee annual");
    const changed = await put(s.token, `/structure/${s.c1}/items/${exam.id}`, { name: "Annual exam", group: "separate", amount: 700, dueDate: "2027-03-01" });
    expect(changed.status, JSON.stringify(changed.body)).toBe(200);
    expect(item(changed.body.data, "Annual exam")).toMatchObject({ id: exam.id, amount: 700, dueDate: "2027-03-01" });
    expect((await put(s.token, `/structure/${s.c1}/items/${exam.id}`, TUITION)).body.code).toBe("FEE_NAME_TAKEN");
    const removed = await del(s.token, `/structure/${s.c1}/items/${exam.id}`);
    expect(removed.body.data.items).toHaveLength(6);
    expect((await del(s.token, `/structure/${s.c1}/items/${exam.id}`)).body.code).toBe("FEE_ITEM_NOT_FOUND");
    expect((await put(s.token, `/structure/${s.c1}/items/${exam.id}`, TUITION)).body.code).toBe("FEE_ITEM_NOT_FOUND");
  });

  it("say when and by whom the class's fees were last changed", async () => {
    const s = await school();
    expect((await classOf(s.token, s.c1))).toMatchObject({ updatedAt: null, updatedBy: null });
    const before = Date.now();
    await add(s.token, s.c1, TUITION);
    const c = await classOf(s.token, s.c1);
    expect(c.updatedBy).toBe("Asha Verma");
    expect(new Date(c.updatedAt!).getTime()).toBeGreaterThanOrEqual(before - 1000);
    await request(app).post(`${api}/structure/${s.c1}/copy`).set(auth(s.token)).send({ toClassIds: [s.c2] });
    expect((await classOf(s.token, s.c2)).updatedBy).toBe("Asha Verma");
  });

  it("keep both fees when two people add one at the same moment", async () => {
    const s = await school();
    const [a, b] = await Promise.all([add(s.token, s.c1, TUITION), add(s.token, s.c1, { name: "Admission fee", group: "admission", amount: 5000 })]);
    expect([a.status, b.status], JSON.stringify([a.body, b.body])).toEqual([201, 201]);
    expect((await classOf(s.token, s.c1)).items.map((i) => i.name)).toEqual(["Tuition fee", "Admission fee"]);
  });

  it("stop at forty fees", async () => {
    const s = await school();
    for (let i = 1; i <= 40; i++) expect((await add(s.token, s.c1, { name: `Fee ${i}`, group: "admission", amount: 1 })).status).toBe(201);
    expect((await add(s.token, s.c1, { name: "One more", group: "admission", amount: 1 })).body.code).toBe("TOO_MANY_FEES");
  });
});

describe("how the yearly fee is paid", () => {
  it("keeps the instalments the school chose, in the order of their dates", async () => {
    const s = await school();
    await designClass(s.token, s.c1);
    const res = await plan(s.token, s.c1, { type: "quarterly", instalments: [...quarters(5000, 5000, 5000, 5000)].reverse() });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.plan).toEqual({ type: "quarterly", instalments: kept([5000, 5000, 5000, 5000]), total: 20000, matches: true });
    expect((await classOf(s.token, s.c1)).plan).toMatchObject({ type: "quarterly" });
  });

  it("accepts amounts that differ, as long as they add up to the yearly fee", async () => {
    const s = await school();
    await designClass(s.token, s.c1);
    const two = [
      { dueDate: "2026-04-10", amount: 12000.5 },
      { dueDate: "2026-10-10", amount: 7999.5 },
    ];
    expect((await plan(s.token, s.c1, { type: "custom", instalments: two })).body.data.plan).toMatchObject({ instalments: two, total: 20000, matches: true });
  });

  it("says what is wrong and keeps nothing", async () => {
    const s = await school();
    expect((await plan(s.token, s.c1, { type: "once", instalments: [{ dueDate: "2026-04-10", amount: 100 }] })).body.code).toBe("NO_YEARLY_FEE");
    await designClass(s.token, s.c1);
    const say = async (body: object) => details(await plan(s.token, s.c1, { type: "custom", ...body }));
    expect(await say({ instalments: quarters(5000, 5000, 5000, 4500) })).toEqual([{ path: "instalments", message: "The instalments add up to ₹19,500, but the yearly fee is ₹20,000" }]);
    expect(await say({ instalments: [] })).toEqual([{ path: "instalments", message: "Add at least one instalment" }]);
    expect(await say({ instalments: Array.from({ length: 13 }, (_, i) => ({ dueDate: `2026-04-${String(i + 1).padStart(2, "0")}`, amount: 1 })) })).toEqual([{ path: "instalments", message: "Up to 12 instalments" }]);
    expect(await say({ instalments: [{ dueDate: "2026-04-10", amount: 10000 }, { dueDate: "2026-04-10", amount: 10000 }] })).toEqual([{ path: "instalments.1.dueDate", message: "Each instalment needs its own date" }]);
    expect(await say({ instalments: [{ dueDate: "2027-04-10", amount: 20000 }] })).toEqual([{ path: "instalments.0.dueDate", message: "Choose a day in 2026-2027" }]);
    expect((await say({ instalments: [{ dueDate: "", amount: 20000 }] }))[0].path).toBe("instalments.0.dueDate");
    expect((await say({ instalments: [{ dueDate: "2026-04-10", amount: 0 }] }))[0]).toEqual({ path: "instalments.0.amount", message: "Enter an amount above 0" });
    expect((await plan(s.token, s.c1, { type: "weekly", instalments: quarters(5000, 5000, 5000, 5000) })).body.details[0].path).toBe("type");
    expect((await classOf(s.token, s.c1)).plan).toBeNull();
  });

  it("equal instalments follow the yearly fee when it changes", async () => {
    const s = await school();
    const c = await designClass(s.token, s.c1);
    await plan(s.token, s.c1, { type: "quarterly", instalments: quarters(5000, 5000, 5000, 5000) });
    const raised = await put(s.token, `/structure/${s.c1}/items/${item(c, "Tuition fee").id}`, { ...TUITION, amount: 18001 });
    // 21,001 in four: whole rupees, the last one taking what is left over.
    expect(raised.body.data.plan).toEqual({ type: "quarterly", instalments: kept([5250, 5250, 5250, 5251]), total: 21001, matches: true });
  });

  it("amounts the school changed itself are left as they are, and said not to match", async () => {
    const s = await school();
    await designClass(s.token, s.c1);
    await plan(s.token, s.c1, { type: "custom", instalments: quarters(8000, 4000, 4000, 4000) });
    const more = await add(s.token, s.c1, { name: "Library fee", group: "yearly", amount: 1000 });
    // What the school wrote is shown as it is; what is asked meanwhile is the new yearly fee in equal parts.
    expect(more.body.data.plan).toEqual({ type: "custom", instalments: kept([8000, 4000, 4000, 4000], [5250, 5250, 5250, 5250]), total: 20000, matches: false });
    // A separate fee does not touch the instalments.
    expect((await add(s.token, s.c1, { name: "Picnic", group: "separate", amount: 300, dueDate: "2026-12-01" })).body.data.plan.matches).toBe(false);
  });

  it("goes with the last yearly fee", async () => {
    const s = await school();
    const made = await add(s.token, s.c1, TUITION);
    await plan(s.token, s.c1, { type: "once", instalments: [{ dueDate: "2026-04-10", amount: 17000 }] });
    expect((await del(s.token, `/structure/${s.c1}/items/${made.body.data.items[0].id}`)).body.data.plan).toBeNull();
  });
});

describe("the discount for paying the yearly fee at once", () => {
  it("takes a percentage off the whole yearly fee, to a whole rupee, and follows it", async () => {
    const s = await school();
    await designClass(s.token, s.c1);
    const res = await discount(s.token, s.c1, { percent: 5, lastDay: "2026-04-30" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.fullPay).toEqual({ percent: 5, lastDay: "2026-04-30", itemIds: [], itemNames: [], off: 1000, oldOff: 1000, yearly: 19000, oldYearly: 19000, newStudent: 27200, existingStudent: 20200 });
    // A new yearly fee is discounted too.
    const more = await add(s.token, s.c1, { name: "Library fee", group: "yearly", amount: 1010 });
    expect(more.body.data.fullPay).toMatchObject({ off: 1051, yearly: 19959 });
    expect((await del(s.token, `/structure/${s.c1}/full-pay`)).body.data.fullPay).toBeNull();
  });

  it("may be only on some yearly fees; with none of them left it is gone", async () => {
    const s = await school();
    const c = await designClass(s.token, s.c1);
    const tuition = item(c, "Tuition fee");
    const res = await discount(s.token, s.c1, { percent: 10, lastDay: "2026-04-30", itemIds: [tuition.id] });
    expect(res.body.data.fullPay).toMatchObject({ itemIds: [tuition.id], itemNames: ["Tuition fee"], off: 1700, yearly: 18300 });
    expect((await del(s.token, `/structure/${s.c1}/items/${tuition.id}`)).body.data.fullPay).toBeNull();
  });

  it("says what is wrong: the percentage, the last day, the fees", async () => {
    const s = await school();
    expect((await discount(s.token, s.c1, { percent: 5, lastDay: "2026-04-30" })).body.code).toBe("NO_YEARLY_FEE");
    const c = await designClass(s.token, s.c1);
    const say = async (over: object) => details(await discount(s.token, s.c1, { percent: 5, lastDay: "2026-04-30", ...over }));
    expect(await say({ percent: 0 })).toEqual([{ path: "percent", message: "Enter a percentage above 0" }]);
    expect(await say({ percent: 101 })).toEqual([{ path: "percent", message: "A percentage cannot be more than 100" }]);
    expect(await say({ lastDay: "2027-04-01" })).toEqual([{ path: "lastDay", message: "Choose a day in 2026-2027" }]);
    expect(await say({ itemIds: [item(c, "Admission fee").id] })).toEqual([{ path: "itemIds", message: "Choose from the yearly fees" }]);
    expect((await classOf(s.token, s.c1)).fullPay).toBeNull();
  });
});

describe("copying a class's fees", () => {
  const copy = (token: string, from: string, toClassIds: string[]) => post(token, `/structure/${from}/copy`, { toClassIds });

  it("gives other classes the same fees, instalments and discount, replacing theirs", async () => {
    const s = await school();
    const c = await designClass(s.token, s.c1);
    await plan(s.token, s.c1, { type: "quarterly", instalments: quarters(5000, 5000, 5000, 5000) });
    await discount(s.token, s.c1, { percent: 10, lastDay: "2026-04-30", itemIds: [item(c, "Tuition fee").id] });
    await add(s.token, s.c3, { name: "Old fee", group: "admission", amount: 9 });

    const res = await copy(s.token, s.c1, [s.c2, s.c3, s.c1]);
    expect(res.body.data).toEqual({ copied: 2 });
    const source = await classOf(s.token, s.c1);
    for (const id of [s.c2, s.c3]) {
      const made = await classOf(s.token, id);
      const bare = (k: ClassFees) => k.items.map(({ id: _id, ...rest }) => rest);
      expect(bare(made)).toEqual(bare(source));
      expect(made.plan).toEqual(source.plan);
      expect(made.fullPay).toMatchObject({ percent: 10, off: 1700, itemIds: [item(made, "Tuition fee").id] });
      expect(item(made, "Tuition fee").id).not.toBe(item(source, "Tuition fee").id);
    }
  });

  it("refuses an empty source, no other class, or a class that is not the school's, copying nothing", async () => {
    const s = await school();
    expect((await copy(s.token, s.c1, [s.c2])).body.code).toBe("NOTHING_TO_COPY");
    await add(s.token, s.c1, TUITION);
    expect(details(await copy(s.token, s.c1, [s.c1]))).toEqual([{ path: "toClassIds", message: "Choose a class other than the one you copy from" }]);
    expect(details(await copy(s.token, s.c1, []))).toEqual([{ path: "toClassIds", message: "Choose at least one class" }]);
    const theirs = (await school("Moonrise Public School")).c1;
    expect((await copy(s.token, s.c1, [s.c2, theirs])).body.code).toBe("CLASS_NOT_FOUND");
    expect((await classOf(s.token, s.c2)).items).toEqual([]);
  });
});

describe("the school's fee reminder", () => {
  const reminder = async (token: string) => (await get(token, "/structure")).body.data.reminder;

  it("is saved once for the school; each part may be switched off", async () => {
    const s = await school();
    const res = await put(s.token, "/reminder", { beforeDays: 3, everyDays: null });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toEqual({ beforeDays: 3, everyDays: null });
    expect(await reminder(s.token)).toEqual({ beforeDays: 3, everyDays: null });
    await put(s.token, "/reminder", { beforeDays: null, everyDays: 15 });
    expect(await reminder(s.token)).toEqual({ beforeDays: null, everyDays: 15 });
    expect(await reminder((await school("Moonrise Public School")).token)).toEqual({ beforeDays: 5, everyDays: 7 });
  });

  it("takes whole days from 1 to 30", async () => {
    const s = await school();
    for (const days of [0, 31, 2.5]) {
      expect(details(await put(s.token, "/reminder", { beforeDays: days, everyDays: 7 }))).toEqual([{ path: "beforeDays", message: "Enter 1 to 30 days" }]);
    }
    expect(details(await put(s.token, "/reminder", { beforeDays: 5, everyDays: 99 }))).toEqual([{ path: "everyDays", message: "Enter 1 to 30 days" }]);
    expect(await reminder(s.token)).toEqual({ beforeDays: 5, everyDays: 7 });
  });
});

describe("the sections of the fee structure", () => {
  // The order the owner asked for (2026-12-07): admission first, then the yearly fee and how it is paid, the separate fees last.
  const DEFAULTS: Section[] = [
    { id: "admission", name: "At admission", kind: "admission" },
    { id: "yearly", name: "Yearly fee", kind: "yearly" },
    { id: "plan", name: "How the yearly fee is paid", kind: "plan" },
    { id: "separate", name: "Separate fees", kind: "separate" },
  ];
  const of = (id: string) => DEFAULTS.find((x) => x.id === id)!;
  const sections = async (token: string) => (await get(token, "/structure")).body.data.sections as Section[];
  const save = (token: string, list: object[]) => put(token, "/sections", { sections: list });

  it("are four to start with, and every fee is in one", async () => {
    const s = await school();
    expect(await sections(s.token)).toEqual(DEFAULTS);
    const c = await designClass(s.token, s.c1);
    expect(item(c, "Tuition fee").sectionId).toBe("yearly");
    expect(item(c, "Uniform").sectionId).toBe("separate");
    expect(item(c, "Admission fee").sectionId).toBe("admission");
  });

  it("can be renamed, added, put in another order and removed, for the whole school", async () => {
    const s = await school();
    const res = await save(s.token, [
      { id: "yearly", name: "  School   fee ", kind: "yearly" },
      { name: "Activities", kind: "yearly" },
      { id: "plan", name: "Instalments", kind: "plan" },
      { id: "admission", name: "At admission", kind: "admission" },
    ]);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const saved = res.body.data.sections as Section[];
    expect(saved.map((x) => [x.name, x.kind])).toEqual([["School fee", "yearly"], ["Activities", "yearly"], ["Instalments", "plan"], ["At admission", "admission"]]);
    expect(saved[1].id).not.toBe("yearly");
    expect(await sections(s.token)).toEqual(saved);
    expect(await sections((await school("Moonrise Public School")).token)).toEqual(DEFAULTS);
    // A removed section can be made again.
    const back = await save(s.token, [...saved, { name: "Separate fees", kind: "separate" }]);
    expect(back.body.data.sections.at(-1)).toMatchObject({ name: "Separate fees", kind: "separate" });
  });

  it("a fee of a section of its own counts like the others of its kind", async () => {
    const s = await school();
    const made = (await save(s.token, [...DEFAULTS, { name: "Activities", kind: "yearly" }])).body.data.sections as Section[];
    const activities = made.at(-1)!.id;
    await add(s.token, s.c1, TUITION);
    const abacus = await add(s.token, s.c1, { name: "Abacus", group: "yearly", amount: 3000, sectionId: activities });
    expect(abacus.status, JSON.stringify(abacus.body)).toBe(201);
    expect(item(abacus.body.data, "Abacus").sectionId).toBe(activities);
    expect(item(abacus.body.data, "Tuition fee").sectionId).toBe("yearly");
    expect(abacus.body.data.totals.yearly).toBe(20000);
    // Changing a fee without naming a section leaves it where it is.
    const changed = await put(s.token, `/structure/${s.c1}/items/${item(abacus.body.data, "Abacus").id}`, { name: "Abacus", group: "yearly", amount: 3500 });
    expect(item(changed.body.data, "Abacus").sectionId).toBe(activities);
    // A section of another kind, or one that is not there, is refused.
    for (const sectionId of ["admission", "plan", "nothing"]) {
      expect(details(await add(s.token, s.c1, { name: "Chess", group: "yearly", amount: 1, sectionId }))).toEqual([{ path: "sectionId", message: "Choose a section" }]);
    }
  });

  it("one that holds fees cannot be removed, and the school is told where they are", async () => {
    const s = await school();
    await add(s.token, s.c1, TUITION);
    await add(s.token, s.c2, TUITION);
    const res = await save(s.token, DEFAULTS.filter((x) => x.id !== "yearly"));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("FEE_SECTION_IN_USE");
    expect(res.body.message).toBe("Remove the fees in Yearly fee first (Class 1, Class 2).");
    expect(await sections(s.token)).toEqual(DEFAULTS);
  });

  it("say what is wrong", async () => {
    const s = await school();
    const say = async (list: object[]) => details(await save(s.token, list));
    expect(await say([{ id: "yearly", name: " ", kind: "yearly" }])).toEqual([{ path: "sections.0.name", message: "Enter the name of the section" }]);
    expect(await say([of("yearly"), { name: "yearly FEE", kind: "separate" }])).toEqual([{ path: "sections.1.name", message: "Two sections have this name" }]);
    expect(await say([of("yearly"), of("plan"), { name: "Plan two", kind: "plan" }])).toEqual([{ path: "sections.2.kind", message: "Only one section for the instalments" }]);
    expect(await say([of("plan")])).toEqual([{ path: "sections", message: "Keep at least one section for fees" }]);
    expect(await say([])).toEqual([{ path: "sections", message: "Keep at least one section for fees" }]);
    expect(await say(Array.from({ length: 13 }, (_, i) => ({ name: `Part ${i}`, kind: "separate" })))).toEqual([{ path: "sections", message: "Up to 12 sections" }]);
    expect(await say([{ id: "yearly", name: "Yearly fee", kind: "separate" }])).toEqual([{ path: "sections.0.kind", message: "A section keeps how its fees are paid" }]);
    expect(await say([{ id: "gone", name: "Gone", kind: "separate" }])).toEqual([{ path: "sections.0.id", message: "That section is no longer there. Open the page again." }]);
    expect(await sections(s.token)).toEqual(DEFAULTS);
  });

  it("a past year still shows the fees of a section removed since", async () => {
    const s = await school();
    await add(s.token, s.c1, { name: "Exam fee", group: "separate", amount: 600, dueDate: "2026-09-15" });
    const next = (await request(app).post(`${academics}/academic-years`).set(auth(s.token)).send({ name: "2027-2028", startDate: "2027-04-01", endDate: "2028-03-31" })).body.data.id as string;
    const old = (await AcademicYear.findOne({ tenantId: s.tenantId, status: "active" }).lean())!._id.toString();
    await AcademicYear.updateOne({ _id: old, tenantId: s.tenantId }, { $set: { status: "closed" } });
    await AcademicYear.updateOne({ _id: next, tenantId: s.tenantId }, { $set: { status: "active" } });
    expect((await save(s.token, [of("yearly"), of("admission")])).status).toBe(200);

    const past = (await request(app).get(`${api}/structure`).set({ ...auth(s.token), "X-Academic-Year": old })).body.data;
    expect(past.sections.map((x: Section) => x.id)).toEqual(["yearly", "admission", "separate"]);
    expect(past.classes[0].items[0]).toMatchObject({ name: "Exam fee", sectionId: "separate" });
    expect((await sections(s.token)).map((x) => x.id)).toEqual(["yearly", "admission"]);
    // With no section of its kind left, a new fee of that kind is refused.
    expect(details(await add(s.token, s.c1, { name: "Picnic", group: "separate", amount: 1, dueDate: "2027-09-15" }))).toEqual([{ path: "sectionId", message: "Choose a section" }]);
    // A past year's sections cannot be changed from it.
    expect((await request(app).put(`${api}/sections`).set({ ...auth(s.token), "X-Academic-Year": old }).send({ sections: DEFAULTS })).body.code).toBe("YEAR_READ_ONLY");
  });

  it("are changed only by those who may change the fees", async () => {
    const s = await school();
    expect((await save(await addColleague(s.tenantId, "accountant"), DEFAULTS)).status).toBe(200);
    expect((await save(await addColleague(s.tenantId, "teacher"), DEFAULTS)).status).toBe(403);
  });
});

describe("the session", () => {
  it("keeps its own fees: a year that is over can only be looked at, and the new one starts empty", async () => {
    const s = await school();
    await add(s.token, s.c1, TUITION);
    const next = (await request(app).post(`${academics}/academic-years`).set(auth(s.token)).send({ name: "2027-2028", startDate: "2027-04-01", endDate: "2028-03-31" })).body.data.id as string;
    const old = (await AcademicYear.findOne({ tenantId: s.tenantId, status: "active" }).lean())!._id.toString();
    await AcademicYear.updateOne({ _id: old, tenantId: s.tenantId }, { $set: { status: "closed" } });
    await AcademicYear.updateOne({ _id: next, tenantId: s.tenantId }, { $set: { status: "active" } });

    expect((await classOf(s.token, s.c1)).items).toEqual([]);
    const looking = { ...auth(s.token), "X-Academic-Year": old };
    const past = await request(app).get(`${api}/structure`).set(looking);
    expect(past.body.data.year).toMatchObject({ name: "2026-2027", status: "closed" });
    expect(past.body.data.classes.find((c: ClassFees) => c.id === s.c1).items).toHaveLength(1);
    for (const res of [
      await request(app).post(`${api}/structure/${s.c1}/items`).set(looking).send(TUITION),
      await request(app).put(`${api}/structure/${s.c1}/plan`).set(looking).send({ type: "once", instalments: [{ dueDate: "2026-04-10", amount: 17000 }] }),
      await request(app).put(`${api}/reminder`).set(looking).send({ beforeDays: 1, everyDays: 1 }),
    ]) {
      expect(res.body.code).toBe("YEAR_READ_ONLY");
    }
  });

  it("is needed before a fee can be added", async () => {
    const s = await school();
    await AcademicYear.updateOne({ tenantId: s.tenantId, status: "active" }, { $set: { status: "closed" } });
    expect((await get(s.token, "/structure")).body.data.year).toBeNull();
    expect((await add(s.token, s.c1, TUITION)).body.code).toBe("NO_ACADEMIC_YEAR");
  });
});

describe("who may see and change the fees", () => {
  it("is the school admin, the principal and the accountant; the director only looks; a teacher is not let in", async () => {
    const s = await school();
    const accountant = await addColleague(s.tenantId, "accountant");
    const principal = await addColleague(s.tenantId, "principal");
    expect((await get(accountant, "/structure")).status).toBe(200);
    expect((await add(accountant, s.c1, TUITION)).status).toBe(201);
    expect((await put(principal, "/reminder", { beforeDays: 2, everyDays: 7 })).status).toBe(200);
    // The director (management) sees the fees, only to look (2026-12-07, owner: "sirf dekhna"); a teacher not at all.
    const director = await addColleague(s.tenantId, "management");
    const teacher = await addColleague(s.tenantId, "teacher");
    expect((await get(director, "/structure")).status).toBe(200);
    expect((await get(teacher, "/structure")).status).toBe(403);
    for (const token of [director, teacher]) {
      expect((await add(token, s.c2, TUITION)).status).toBe(403);
      expect((await plan(token, s.c1, { type: "once", instalments: [] })).status).toBe(403);
      expect((await put(token, "/reminder", { beforeDays: 1, everyDays: 1 })).status).toBe(403);
    }
    expect((await request(app).get(`${api}/structure`)).status).toBe(401);
  });
});
