import request from "supertest";
import { Types } from "mongoose";
import app from "../app";
import { FeeAccount } from "../main/fees/models/FeeAccount";
import { todayInIndia } from "../main/students/schemas/students.schemas";
import { createSchool } from "./schools";

/**
 * A school for the tests of student fees (docs/fees.md). The session is laid around today (150 days before to 200 days after), so a test reads
 * the same on whatever day it runs: `day(-10)` is always a day that has passed and `day(30)` one still to come.
 */
const DAY_MS = 86_400_000;
export const day = (offset: number) => new Date(Date.parse(`${todayInIndia()}T00:00:00.000Z`) + offset * DAY_MS).toISOString().slice(0, 10);
export const YEAR = { name: "2026-2027", startDate: day(-150), endDate: day(200) };
/** The days the yearly fee is paid on: two have passed, two are to come. */
export const DUE_DAYS = [day(-100), day(-10), day(30), day(120)];

const api = "/api/v1/fees";
const academics = "/api/v1/academics";
export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
export const get = (token: string, path: string) => request(app).get(`${api}${path}`).set(auth(token));
export const post = (token: string, path: string, body: object = {}) => request(app).post(`${api}${path}`).set(auth(token)).send(body);
export const put = (token: string, path: string, body: object) => request(app).put(`${api}${path}`).set(auth(token)).send(body);
export const del = (token: string, path: string) => request(app).delete(`${api}${path}`).set(auth(token));

let mobiles = 0;

/** Admits a student; `from` is the day they joined (long ago unless said). Their parent's mobile is their own. */
export async function admit(token: string, classId: string, firstName: string, from = day(-140), over: object = {}) {
  mobiles += 1;
  const res = await request(app)
    .post("/api/v1/students")
    .set(auth(token))
    .send({
      firstName,
      lastName: "Verma",
      gender: "Female",
      dateOfBirth: "2016-05-14",
      admissionDate: from,
      address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
      previousSchool: { name: "Little Flower School" },
      classId,
      sectionId: null,
      guardians: [{ name: `Parent of ${firstName}`, relation: "Father", isPrimary: true, mobile: `98${String(mobiles).padStart(8, "0")}` }],
      ...over,
    });
  if (res.status !== 201) throw new Error(`Not admitted: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data as { id: string; admissionNumber: string; guardians: { id: string; mobile: string }[] };
}

export const addFee = async (token: string, classId: string, body: object) => {
  const res = await post(token, `/structure/${classId}/items`, body);
  if (res.status !== 201) throw new Error(`Fee not added: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data.items as { id: string; name: string }[];
};

/**
 * Class 1 asks: tuition 20,000 in four instalments of 5,000 (DUE_DAYS), an exam fee of 600 due in 30 days, an optional uniform of 1,500
 * due in 60 days, and at admission a fee of 5,000 and caution money of 2,000. Class 2 has no fees.
 */
export async function feeSchool(name = "Sunrise Public School") {
  const s = await createSchool(name);
  const year = (await request(app).post(`${academics}/academic-years/initial`).set(auth(s.token)).send(YEAR)).body.data;
  const klass = async (className: string) => (await request(app).post(`${academics}/classes`).set(auth(s.token)).send({ name: className, capacity: 500, sectionCount: 0 })).body.data.id as string;
  const c1 = await klass("Class 1");
  const c2 = await klass("Class 2");
  await addFee(s.token, c1, { name: "Tuition fee", group: "yearly", amount: 20000 });
  const planned = await put(s.token, `/structure/${c1}/plan`, { type: "custom", instalments: DUE_DAYS.map((dueDate) => ({ dueDate, amount: 5000 })) });
  if (planned.status !== 200) throw new Error(`No plan: ${JSON.stringify(planned.body)}`);
  await addFee(s.token, c1, { name: "Exam fee", group: "separate", amount: 600, dueDate: day(30) });
  await addFee(s.token, c1, { name: "Uniform", group: "separate", amount: 1500, dueDate: day(60), optional: true });
  await addFee(s.token, c1, { name: "Admission fee", group: "admission", amount: 5000 });
  const items = await addFee(s.token, c1, { name: "Caution money", group: "admission", amount: 2000, refundable: true });
  const itemId = (feeName: string) => items.find((i) => i.name === feeName)!.id;
  return { ...s, yearId: year.id as string, c1, c2, itemId };
}

/** What Class 1 asks of a new student, and of an old one (without the optional uniform). */
export const NEW_TOTAL = 27600;
export const OLD_TOTAL = 20600;

export type Line = { id: string; kind: string; name: string; dueDate: string; amount: number; discount: number; off: number; net: number; paid: number; due: number; status: string; optional: boolean };
export type Account = {
  student: { id: string; name: string; admissionNumber: string; classLabel: string | null; status: string; admissionDate: string; guardians: { name: string; mobile: string | null }[] };
  school: { name: string };
  year: { id: string; name: string; status: string };
  years: { id: string; name: string; due: number }[];
  coming: { due: number; now: number; next: { date: string; amount: number; names: string[] } | null; cheques: { number: string; amount: number; mode: string }[] };
  today: string;
  type: string;
  custom: boolean;
  discount: { mode: string; value: number; on: string; of: number | null; reason: string; amount: number; by: string } | null;
  optional: { itemId: string; name: string; amount: number; chosen: boolean; locked: boolean }[];
  lines: Line[];
  totals: { total: number; discount: number; paid: number; due: number; dueNow: number; late: number; refunded: number; received: number; advance: number; pending: number; moved?: number };
  moves?: { to: string; amount: number; at: string }[];
  onceOffer: { percent: number; off: number; pay: number; lastDay: string } | null;
  payments: { id: string; number: string; paidOn: string; mode: string; reference: string | null; amount: number; off: number; status: string; receivedBy: string; advance: number; source: string; clearance: { status: string; on: string | null; by: string | null } | null; lines: { name: string; amount: number; off: number; fromAdvance?: boolean }[]; cancelled: { reason: string; by: string } | null }[];
  refunds: { id: string; amount: number; status: string; note: string; fromAdvance?: number; moved?: boolean }[];
  waivedFines: { lineId: string; reason: string; by: string; at: string }[];
  settlement: { total: number; note: string } | null;
};

export async function account(token: string, studentId: string, query = ""): Promise<Account> {
  const res = await get(token, `/students/${studentId}${query}`);
  if (res.status !== 200) throw new Error(`No account: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data as Account;
}

/** A payment taken in cash today, unless said otherwise. */
export const pay = (token: string, studentId: string, amount: number, over: object = {}) => post(token, `/students/${studentId}/payments`, { amount, paidOn: day(0), mode: "cash", ...over });

/** As if the account had been there from the first day of the session: fees whose dates have passed can no longer be re-priced. */
export const fromTheStart = (tenantId: string) =>
  FeeAccount.collection.updateMany({ tenantId: new Types.ObjectId(tenantId) }, { $set: { "lines.$[].since": new Date(`${day(-150)}T00:00:00.000Z`) } });
