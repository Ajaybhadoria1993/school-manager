import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { admit, auth, day, feeSchool } from "../../../test/fees";
import { addColleague } from "../../../test/schools";

/**
 * Events and functions (2026-12-07, owner: "Event & Function ka tab banao... annual function mein per student 500 rupaye... ise school fees se alag
 * rakhna"; his choices: the office takes the money, classes are chosen, an event is compulsory or optional, no form). docs/events.md.
 */

const api = "/api/v1/school-events";
const get = (token: string, path = "") => request(app).get(`${api}${path}`).set(auth(token));
const post = (token: string, path: string, body: object = {}) => request(app).post(`${api}${path}`).set(auth(token)).send(body);
const put = (token: string, path: string, body: object) => request(app).put(`${api}${path}`).set(auth(token)).send(body);
const del = (token: string, path: string) => request(app).delete(`${api}${path}`).set(auth(token));

const ANNUAL = { title: "Annual Function", startDate: day(10), classIds: [] as string[], note: "Come in white dress", charge: { amount: 500, dueDate: day(5) }, participation: "compulsory" };

let school: Awaited<ReturnType<typeof feeSchool>>;
let kids: { asha: string; kabir: string; mira: string };
beforeEach(async () => {
  await seedSuperAdmin();
  school = await feeSchool();
  // Asha and Kabir in Class 1, Mira in Class 2.
  kids = { asha: (await admit(school.token, school.c1, "Asha")).id, kabir: (await admit(school.token, school.c1, "Kabir")).id, mira: (await admit(school.token, school.c2, "Mira")).id };
});

const make = async (body: object = ANNUAL) => {
  const res = await post(school.token, "", body);
  if (res.status !== 201) throw new Error(`Not made: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data as { id: string };
};
const pay = (eventId: string, studentId: string, amount: number, over: object = {}) => post(school.token, `/${eventId}/students/${studentId}/payments`, { amount, mode: "cash", ...over });
const rowOf = async (eventId: string, studentId: string) => ((await get(school.token, `/${eventId}/students`)).body.data.items as { studentId: string }[]).find((r) => r.studentId === studentId);

describe("making an event", () => {
  it("keeps what was said and counts the children it is for", async () => {
    const made = await post(school.token, "", ANNUAL);
    expect(made.status).toBe(201);
    expect(made.body.data).toMatchObject({ title: "Annual Function", startDate: day(10), endDate: day(10), everyone: true, classNames: [], note: "Come in white dress", charge: { amount: 500, dueDate: day(5) }, participation: "compulsory", status: "upcoming" });
    expect(made.body.data.figures).toEqual({ students: 3, joining: 3, notJoining: 0, notAsked: 0, paid: 0, part: 0, due: 3, expected: 1500, collected: 0, left: 1500 });

    const list = (await get(school.token)).body.data;
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({ id: made.body.data.id, title: "Annual Function" });
  });

  it("for some classes: only their children", async () => {
    const event = await make({ ...ANNUAL, title: "Class 1 picnic", classIds: [school.c1], startDate: day(3), endDate: day(4), charge: { amount: 500, dueDate: day(2) } });
    const one = (await get(school.token, `/${event.id}`)).body.data;
    expect(one).toMatchObject({ everyone: false, classNames: ["Class 1"], startDate: day(3), endDate: day(4) });
    expect(one.figures.students).toBe(2);
    const rows = (await get(school.token, `/${event.id}/students`)).body.data.items;
    expect(rows.map((r: { name: string }) => r.name).sort()).toEqual(["Asha Verma", "Kabir Verma"]);
    // Mira is not on it: nothing is taken from her for it.
    expect((await pay(event.id, kids.mira, 500)).body.code).toBe("STUDENT_NOT_FOUND");
  });

  it("says what is wrong, box by box", async () => {
    const res = await post(school.token, "", { title: "", startDate: "2026-13-40", charge: { amount: 0 }, participation: "sometimes" });
    expect(res.status).toBe(400);
    expect(res.body.details.map((d: { path: string }) => d.path)).toEqual(expect.arrayContaining(["title", "startDate", "charge.amount", "participation"]));
    expect((await post(school.token, "", { ...ANNUAL, endDate: day(2) })).body.details[0]).toEqual({ path: "endDate", message: "The last day cannot be before the first" });
    expect((await post(school.token, "", { ...ANNUAL, charge: { amount: 500, dueDate: day(20) } })).body.details[0]).toEqual({ path: "charge.dueDate", message: "The pay-by day cannot be after the event" });
    // A class that is not the school's.
    expect((await post(school.token, "", { ...ANNUAL, classIds: ["507f1f77bcf86cd799439011"] })).body.code).toBe("CLASS_NOT_FOUND");
  });

  it("an event with nothing to pay takes no money", async () => {
    const event = await make({ ...ANNUAL, title: "Sports day", charge: null });
    expect((await get(school.token, `/${event.id}`)).body.data.figures).toMatchObject({ students: 3, expected: 0, collected: 0 });
    expect((await pay(event.id, kids.asha, 100)).body.code).toBe("EVENT_FREE");
  });
});

describe("taking the money (compulsory)", () => {
  it("in parts, with its own receipts (not fee receipts), and never more than asked", async () => {
    const event = await make();
    const first = await pay(event.id, kids.asha, 300);
    expect(first.status).toBe(201);
    expect(first.body.data).toMatchObject({ number: "EV/2026-2027/0001", amount: 300, mode: "cash", paidOn: day(0), studentName: "Asha Verma", eventTitle: "Annual Function", status: "valid" });
    expect(await rowOf(event.id, kids.asha)).toMatchObject({ status: "part", paid: 300, due: 200 });

    const over = await pay(event.id, kids.asha, 300);
    expect(over.status).toBe(400);
    expect(over.body.details[0]).toEqual({ path: "amount", message: "Only ₹200 is still to pay" });
    expect((await pay(event.id, kids.asha, 200)).body.data.number).toBe("EV/2026-2027/0002");
    expect(await rowOf(event.id, kids.asha)).toMatchObject({ status: "paid", paid: 500, due: 0 });
    expect((await pay(event.id, kids.asha, 1)).body.code).toBe("EVENT_PAID");

    expect((await get(school.token, `/${event.id}`)).body.data.figures).toMatchObject({ paid: 1, part: 0, due: 2, collected: 500, left: 1000 });
    // A cheque is written down by its number.
    expect((await pay(event.id, kids.kabir, 500, { mode: "cheque" })).body.details[0]).toEqual({ path: "reference", message: "Write the cheque or transaction number" });

    // The student's fees know nothing of it.
    const fees = (await request(app).get(`/api/v1/fees/students/${kids.asha}`).set(auth(school.token))).body.data;
    expect(fees.totals.paid).toBe(0);
  });

  it("goes in the day book as event money, apart from fees, and its receipt is a PDF", async () => {
    const event = await make();
    const receipt = (await pay(event.id, kids.kabir, 500, { mode: "upi" })).body.data;
    const book = (await request(app).get(`/api/v1/accounts/day-book?from=${day(0)}&to=${day(0)}`).set(auth(school.token))).body.data;
    expect(book.totals).toMatchObject({ fees: 0, events: 500, in: 500 });
    expect(book.entries).toEqual([expect.objectContaining({ type: "event", number: "EV/2026-2027/0001", title: "Kabir Verma", detail: "Annual Function", mode: "upi", in: 500, paper: { kind: "event-receipt", id: receipt.id } })]);

    const pdf = await request(app).get(`/api/v1/accounts/papers/event-receipt/${receipt.id}`).set(auth(school.token)).buffer(true).parse((r, done) => {
      const parts: Buffer[] = [];
      r.on("data", (c: Buffer) => parts.push(c));
      r.on("end", () => done(null, Buffer.concat(parts)));
    });
    expect(pdf.status).toBe(200);
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("a wrong receipt is cancelled with a reason: the money is due again and leaves the day book", async () => {
    const event = await make();
    const receipt = (await pay(event.id, kids.asha, 500)).body.data;
    expect((await post(school.token, `/${event.id}/receipts/${receipt.id}/cancel`, { reason: "" })).status).toBe(400);
    const cancelled = await post(school.token, `/${event.id}/receipts/${receipt.id}/cancel`, { reason: "Wrong child" });
    expect(cancelled.body.data).toMatchObject({ status: "cancelled", cancelled: { reason: "Wrong child" } });
    expect((await post(school.token, `/${event.id}/receipts/${receipt.id}/cancel`, { reason: "Again" })).body.code).toBe("RECEIPT_CANCELLED");
    expect(await rowOf(event.id, kids.asha)).toMatchObject({ status: "due", paid: 0, due: 500 });
    const receipts = (await get(school.token, `/${event.id}/receipts`)).body.data.items;
    expect(receipts).toHaveLength(1);
    const book = (await request(app).get(`/api/v1/accounts/day-book?from=${day(0)}&to=${day(0)}`).set(auth(school.token))).body.data;
    expect(book.totals.events).toBe(0);
  });
});

describe("an optional event", () => {
  it("is paid only by the children whose parents say yes", async () => {
    const event = await make({ ...ANNUAL, title: "Picnic", participation: "optional" });
    expect((await get(school.token, `/${event.id}`)).body.data.figures).toMatchObject({ students: 3, joining: 0, notJoining: 0, notAsked: 3, due: 0, expected: 0 });

    expect((await post(school.token, `/${event.id}/students/${kids.mira}/choice`, { joining: false })).status).toBe(200);
    expect(await rowOf(event.id, kids.mira)).toMatchObject({ choice: "no", status: "not_joining" });
    expect((await pay(event.id, kids.mira, 500)).body.code).toBe("NOT_JOINING");

    // Paying says yes.
    await pay(event.id, kids.asha, 500);
    expect(await rowOf(event.id, kids.asha)).toMatchObject({ choice: "yes", status: "paid" });
    await post(school.token, `/${event.id}/students/${kids.kabir}/choice`, { joining: true });
    expect(await rowOf(event.id, kids.kabir)).toMatchObject({ choice: "yes", status: "due" });
    expect((await get(school.token, `/${event.id}`)).body.data.figures).toEqual({ students: 3, joining: 2, notJoining: 1, notAsked: 0, paid: 1, part: 0, due: 1, expected: 1000, collected: 500, left: 500 });

    // A child who paid cannot be put down as not joining until the receipt is cancelled; back to "not asked" is allowed before paying.
    expect((await post(school.token, `/${event.id}/students/${kids.asha}/choice`, { joining: false })).body.code).toBe("EVENT_HAS_MONEY");
    await post(school.token, `/${event.id}/students/${kids.kabir}/choice`, { joining: null });
    expect(await rowOf(event.id, kids.kabir)).toMatchObject({ choice: null, status: "not_asked" });
  });

  it("a compulsory event has no yes or no", async () => {
    const event = await make();
    expect((await post(school.token, `/${event.id}/students/${kids.asha}/choice`, { joining: false })).body.code).toBe("EVENT_NOT_OPTIONAL");
  });
});

describe("changing and taking off an event", () => {
  it("is free until money is taken; after that the amount, the kind and a class with money stay", async () => {
    const event = await make({ ...ANNUAL, classIds: [school.c1, school.c2] });
    expect((await put(school.token, `/${event.id}`, { ...ANNUAL, classIds: [school.c1, school.c2], charge: { amount: 600, dueDate: null } })).body.data.charge).toEqual({ amount: 600, dueDate: null });
    await pay(event.id, kids.mira, 100);
    const amount = await put(school.token, `/${event.id}`, { ...ANNUAL, classIds: [school.c1, school.c2], charge: { amount: 700, dueDate: null } });
    expect(amount.status).toBe(409);
    expect(amount.body.code).toBe("EVENT_HAS_MONEY");
    expect((await put(school.token, `/${event.id}`, { ...ANNUAL, classIds: [school.c1, school.c2], charge: { amount: 600, dueDate: null }, participation: "optional" })).body.code).toBe("EVENT_HAS_MONEY");
    expect((await put(school.token, `/${event.id}`, { ...ANNUAL, classIds: [school.c1], charge: { amount: 600, dueDate: null } })).body.code).toBe("EVENT_HAS_MONEY");
    // The name, the days and the note can still change.
    const renamed = await put(school.token, `/${event.id}`, { ...ANNUAL, title: "Annual Day", startDate: day(12), classIds: [school.c1, school.c2], charge: { amount: 600, dueDate: null }, note: null });
    expect(renamed.status).toBe(200);
    expect(renamed.body.data).toMatchObject({ title: "Annual Day", startDate: day(12), note: null });

    expect((await del(school.token, `/${event.id}`)).body.code).toBe("EVENT_HAS_MONEY");
    const plain = await make({ ...ANNUAL, title: "Quiz" });
    expect((await del(school.token, `/${plain.id}`)).status).toBe(200);
    expect((await get(school.token, `/${plain.id}`)).status).toBe(404);
  });
});

describe("the calendar", () => {
  it("shows the event, with its money, as the Events tab's own (not changed from the calendar)", async () => {
    const event = await make({ ...ANNUAL, classIds: [school.c1] });
    const cal = (await request(app).get(`/api/v1/classroom/calendar?from=${day(0)}&to=${day(30)}`).set(auth(school.token))).body.data.items;
    expect(cal).toEqual(expect.arrayContaining([{ id: event.id, title: "Annual Function", kind: "event", startDate: day(10), endDate: day(10), note: `Class 1 · ₹500 a child · Come in white dress`, source: "function" }]));
  });
});

describe("who may", () => {
  it("the receptionist and the accountant take the money; only those allowed make events; a teacher sees nothing", async () => {
    const event = await make();
    const reception = await addColleague(school.tenantId, "receptionist");
    expect((await get(reception)).status).toBe(200);
    expect((await post(reception, `/${event.id}/students/${kids.asha}/payments`, { amount: 500, mode: "cash" })).status).toBe(201);
    expect((await post(reception, "", ANNUAL)).status).toBe(403);
    const accountant = await addColleague(school.tenantId, "accountant");
    expect((await post(accountant, "", { ...ANNUAL, title: "Picnic" })).status).toBe(201);
    const teacher = await addColleague(school.tenantId, "teacher");
    expect((await get(teacher)).status).toBe(403);
  });
});
