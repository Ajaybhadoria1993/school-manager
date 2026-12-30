import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { addColleague } from "../../../test/schools";
import { account, admit, auth, day, feeSchool, NEW_TOTAL, pay, post, put, type Account } from "../../../test/fees";
import { Enrolment } from "../../students/models/Enrolment";

/**
 * Money over what is owed is kept as advance, and a cheque counts only when the bank pays it (2026-12-07, owner). After every step the books
 * still add up to the paisa: money received = money on fees + advance + money given back from the advance; cheques waiting count nowhere.
 *
 * Class 1 (test/fees.ts): admission fee 5,000 + caution money 2,000, tuition 20,000 in four instalments of 5,000, exam fee 600: 27,600.
 */
const message = (res: request.Response) => (res.body.details?.[0]?.message ?? res.body.message) as string;
const P = (n: number) => Math.round(n * 100);

function books(a: Account) {
  const counted = a.payments.filter((p) => p.status === "valid");
  const fromAdvance = a.refunds.filter((r) => r.status === "valid").reduce((s, r) => s + P(r.fromAdvance ?? 0), 0);
  expect(P(a.totals.received)).toBe(counted.reduce((s, p) => s + P(p.amount), 0));
  expect(P(a.totals.received)).toBe(P(a.totals.paid) + P(a.totals.advance) + fromAdvance);
  expect(P(a.totals.pending)).toBe(a.payments.filter((p) => p.status === "pending").reduce((s, p) => s + P(p.amount), 0));
  expect(P(a.totals.due)).toBe(P(a.totals.total) - P(a.totals.paid));
  expect(a.totals.advance).toBeGreaterThanOrEqual(0);
  // A receipt's money is on its fees and its advance; a cheque waiting puts nothing anywhere.
  for (const p of a.payments) {
    const on = p.lines.reduce((s, l) => s + P(l.amount), 0);
    if (p.status === "valid") expect(on + P(p.advance)).toBe(P(p.amount));
    if (p.status === "pending") expect(on).toBe(0);
  }
  for (const l of a.lines) expect(P(l.due)).toBe(P(l.net) - P(l.paid));
  return a;
}

const dayBook = async (token: string) => (await request(app).get(`/api/v1/accounts/day-book?from=${day(-1)}&to=${day(0)}`).set(auth(token))).body.data;

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("money over what is owed: the advance", () => {
  it("is taken only when the school says so, goes on the next fee by itself, and is given back first", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    expect(message(await pay(s.token, asha.id, NEW_TOTAL + 1000))).toBe("The amount is more than the ₹27,600 still to pay");
    const paid = await pay(s.token, asha.id, NEW_TOTAL + 1000, { advance: true });
    expect(paid.status, JSON.stringify(paid.body)).toBe(201);
    let a = books(paid.body.data.account);
    expect(a.totals).toMatchObject({ paid: NEW_TOTAL, due: 0, advance: 1000, received: NEW_TOTAL + 1000 });
    expect(a.payments[0]).toMatchObject({ amount: NEW_TOTAL + 1000, advance: 1000 });

    // A fee of the student's own comes: the advance pays it at once.
    const lines = a.lines.map((l) => ({ id: l.id, name: l.name, dueDate: l.dueDate, amount: l.amount }));
    const own = await put(s.token, `/students/${asha.id}/lines`, { lines: [...lines, { name: "Picnic", dueDate: day(20), amount: 600 }] });
    expect(own.status, JSON.stringify(own.body)).toBe(200);
    a = books(own.body.data);
    expect(a.lines.find((l) => l.name === "Picnic")).toMatchObject({ paid: 600, due: 0, status: "paid" });
    expect(a.totals).toMatchObject({ due: 0, advance: 400 });
    expect(a.payments[0].lines.at(-1)).toMatchObject({ name: "Picnic", amount: 600, fromAdvance: true });

    // Money given back comes from the advance first, then from the money paid (caution money).
    a = books((await post(s.token, `/students/${asha.id}/refunds`, { amount: 2400, paidOn: day(0), mode: "cash", note: "Advance and caution money" })).body.data);
    expect(a.totals).toMatchObject({ advance: 0, refunded: 2400, due: 0 });
    expect(a.refunds[0]).toMatchObject({ amount: 2400, fromAdvance: 400 });

    // The receipt cannot be cancelled while money given back stands on it.
    expect((await post(s.token, `/students/${asha.id}/payments/${a.payments[0].id}/cancel`, { reason: "Wrong" })).body.code).toBe("REFUNDS_NEED_THIS_MONEY");
    // Undo the return: the advance is back, and nothing is due.
    a = books((await post(s.token, `/students/${asha.id}/refunds/${a.refunds[0].id}/cancel`, { reason: "Not given" })).body.data);
    expect(a.totals).toMatchObject({ advance: 400, refunded: 0, due: 0 });
  });

  it("pays fees that fall due again after a receipt is cancelled", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const first = await pay(s.token, asha.id, 7000);
    await pay(s.token, asha.id, NEW_TOTAL - 7000 + 3000, { advance: true });
    let a = books(await account(s.token, asha.id));
    expect(a.totals).toMatchObject({ due: 0, advance: 3000 });
    // ₹7,000 is due again; ₹3,000 of it is paid from the advance at once.
    a = books((await post(s.token, `/students/${asha.id}/payments/${first.body.data.receiptId}/cancel`, { reason: "Wrong student" })).body.data);
    expect(a.totals).toMatchObject({ advance: 0, due: 4000, paid: NEW_TOTAL - 4000 });
  });
});

describe("a cheque counts when it is cleared", () => {
  it("waits, then is cleared onto the fees, or bounces with a charge; the day book counts it on the day it cleared", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const cheque = await pay(s.token, asha.id, 5000, { mode: "cheque", reference: "CHQ-1" });
    expect(cheque.status, JSON.stringify(cheque.body)).toBe(201);
    let a = books(cheque.body.data.account);
    expect(a.payments[0]).toMatchObject({ status: "pending", clearance: { status: "pending" }, lines: [] });
    expect(a.totals).toMatchObject({ paid: 0, due: NEW_TOTAL, pending: 5000 });
    // What the cheque covers cannot be taken twice.
    expect(message(await pay(s.token, asha.id, NEW_TOTAL - 5000 + 1))).toBe("The amount is more than the ₹22,600 still to pay (₹5,000 is by a cheque not cleared yet)");
    expect((await dayBook(s.token)).totals.fees).toBe(0);

    // Only someone who may change fees marks it; it goes on the oldest fees.
    const reception = await addColleague(s.tenantId, "management");
    await request(app).put("/api/v1/permissions/management").set(auth(s.token)).send({ permissions: ["fees.collect"] });
    expect((await post(reception, `/students/${asha.id}/payments/${a.payments[0].id}/clear`)).status).toBe(403);
    a = books((await post(s.token, `/students/${asha.id}/payments/${a.payments[0].id}/clear`)).body.data);
    expect(a.payments[0]).toMatchObject({ status: "valid", clearance: { status: "cleared", on: day(0) } });
    expect(a.payments[0].lines).toEqual([
      { name: "Admission fee", amount: 5000, off: 0, fromAdvance: false, left: 0 },
    ]);
    expect(a.totals).toMatchObject({ paid: 5000, pending: 0 });
    expect((await post(s.token, `/students/${asha.id}/payments/${a.payments[0].id}/clear`)).body.code).toBe("FEE_NOT_WAITING");
    expect((await dayBook(s.token)).totals.fees).toBe(5000);

    // A demand draft that comes back: cancelled, with the bank's charge asked as a fee due today.
    const draft = await pay(s.token, asha.id, 2000, { mode: "dd", reference: "DD-9" });
    const id = draft.body.data.receiptId;
    expect(message(await post(s.token, `/students/${asha.id}/payments/${id}/bounce`, { reason: "" }))).toBe("Say why it came back");
    a = books((await post(s.token, `/students/${asha.id}/payments/${id}/bounce`, { reason: "Not enough money", charge: 300 })).body.data);
    expect(a.payments.find((p) => p.id === id)).toMatchObject({ status: "bounced", clearance: { status: "bounced" }, cancelled: { reason: "Not enough money" } });
    expect(a.lines.find((l) => l.name === "Demand draft bounce charge")).toMatchObject({ amount: 300, due: 300, dueDate: day(0) });
    expect(a.totals).toMatchObject({ paid: 5000, pending: 0, total: NEW_TOTAL + 300 });
    expect((await post(s.token, `/students/${asha.id}/payments/${id}/clear`)).body.code).toBe("FEE_NOT_WAITING");
    expect((await dayBook(s.token)).totals.fees).toBe(5000);
  });

  it("calls a demand draft a demand draft, and both by name when both wait", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const draft = await pay(s.token, asha.id, 5000, { mode: "dd", reference: "DD-1" });
    expect(message(await pay(s.token, asha.id, NEW_TOTAL - 5000 + 1))).toBe("The amount is more than the ₹22,600 still to pay (₹5,000 is by a demand draft not cleared yet)");
    await pay(s.token, asha.id, 1000, { mode: "cheque", reference: "CHQ-3" });
    expect(message(await pay(s.token, asha.id, NEW_TOTAL))).toContain("(₹6,000 is by a cheque and demand draft not cleared yet)");
    const cleared = await post(s.token, `/students/${asha.id}/payments/${draft.body.data.receiptId}/clear`);
    expect(cleared.body.message).toBe("Demand draft cleared");
  });

  it("cleared after the fees were paid another way: its money is kept as advance, not lost", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const cheque = await pay(s.token, asha.id, 1000, { mode: "cheque", reference: "CHQ-2" });
    await pay(s.token, asha.id, NEW_TOTAL, { advance: true });
    const a = books((await post(s.token, `/students/${asha.id}/payments/${cheque.body.data.receiptId}/clear`)).body.data);
    expect(a.totals).toMatchObject({ paid: NEW_TOTAL, due: 0, advance: 1000, received: NEW_TOTAL + 1000 });
  });
});

describe("an advance at the end of the year", () => {
  it("comes into next year's fees by itself, once, and is no new money in the day book", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    await pay(s.token, asha.id, NEW_TOTAL + 2000, { advance: true });
    const next = await request(app).post("/api/v1/academics/academic-years").set(auth(s.token)).send({ name: "2027-2028", startDate: day(201), endDate: day(560) });
    expect(next.status, JSON.stringify(next.body)).toBe(201);
    await Enrolment.create({ tenantId: s.tenantId, studentId: asha.id, academicYearId: next.body.data.id, classId: s.c2, sectionId: null, enrolledAt: new Date() });
    expect((await request(app).post(`/api/v1/academics/academic-years/${next.body.data.id}/activate`).set(auth(s.token))).status).toBe(200);

    const now = books(await account(s.token, asha.id));
    expect(now.year.name).toBe("2027-2028");
    expect(now.payments).toEqual([expect.objectContaining({ number: "Advance of 2026-2027", mode: "advance", amount: 2000, status: "valid", source: "carried" })]);
    // Class 2 has no fees yet (a class that had some keeps them in the new year, 2026-12-30): the advance waits for them.
    expect(now.totals).toMatchObject({ total: 0, paid: 0, advance: 2000 });
    const first = books((await put(s.token, `/students/${asha.id}/lines`, { lines: [{ name: "Tuition", dueDate: day(230), amount: 1500 }] })).body.data);
    expect(first.totals).toMatchObject({ paid: 1500, due: 0, advance: 500 });
    const old = books(await account(s.token, asha.id, `?yearId=${s.yearId}`));
    expect(old.totals).toMatchObject({ advance: 0, due: 0 });
    expect(old.refunds).toEqual([expect.objectContaining({ amount: 2000, fromAdvance: 2000, moved: true, note: "Moved to 2027-2028" })]);
    // Read again: nothing moves twice.
    expect(books(await account(s.token, asha.id)).totals.advance).toBe(500);
    expect((await account(s.token, asha.id)).payments).toHaveLength(1);
    expect((await account(s.token, asha.id, `?yearId=${s.yearId}`)).refunds).toHaveLength(1);
    // The day book: the money came in once; nothing went out.
    const book = await dayBook(s.token);
    expect(book.totals).toMatchObject({ fees: NEW_TOTAL + 2000, refunds: 0 });
    // The move cannot be undone by hand.
    expect((await post(s.token, `/students/${asha.id}/payments/${now.payments[0].id}/cancel`, { reason: "x y z" })).body.code).toBe("FEE_RECEIPT_CARRIED");
    expect((await post(s.token, `/students/${asha.id}/refunds/${old.refunds[0].id}/cancel`, { reason: "x y z" })).body.code).toBe("FEE_ADVANCE_MOVED");
  });
});

describe("the same cheque typed twice (QA 2026-12-12)", () => {
  it("is refused for the same student, while a cancelled or bounced one may be typed again", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const first = await pay(s.token, asha.id, 3000, { mode: "cheque", reference: "CHQ-0001" });
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    const again = await pay(s.token, asha.id, 3000, { mode: "cheque", reference: "chq-0001" });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("FEE_CHEQUE_ALREADY_ENTERED");
    expect(message(again)).toBe("Cheque CHQ-0001 is already entered for this student");
    // A different number, and a cheque of another student, are fine.
    expect((await pay(s.token, asha.id, 1000, { mode: "cheque", reference: "CHQ-0002" })).status).toBe(201);
    const ravi = await admit(s.token, s.c1, "Ravi");
    expect((await pay(s.token, ravi.id, 1000, { mode: "cheque", reference: "CHQ-0001" })).status).toBe(201);
    // Bounced: the family brings the cheque again with the same number once the bank pays.
    const id = first.body.data.account.payments[0].id;
    expect((await post(s.token, `/students/${asha.id}/payments/${id}/bounce`, { reason: "Not enough money" })).status).toBe(200);
    expect((await pay(s.token, asha.id, 3000, { mode: "cheque", reference: "CHQ-0001" })).status).toBe(201);
  });
});

describe("what may be given back (QA 2026-12-12, owner: only caution money and an advance)", () => {
  it("is the caution money paid and the advance, never the tuition or the rest of what was paid; the caution is not paid, nothing goes back", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const back = (amount: number) => post(s.token, `/students/${asha.id}/refunds`, { amount, paidOn: day(0), mode: "cash", note: "Back" });
    // Nothing paid yet: nothing to give back.
    expect(message(await back(100))).toBe("Only ₹0 can be given back: the caution money paid and any advance");
    // The whole fee paid: the caution money (2,000) can go back, not a rupee more.
    expect((await pay(s.token, asha.id, NEW_TOTAL)).status).toBe(201);
    expect(message(await back(2001))).toBe("Only ₹2,000 can be given back: the caution money paid and any advance");
    expect((await back(1500)).status).toBe(201);
    expect(message(await back(501))).toBe("Only ₹500 can be given back: the caution money paid and any advance");
    expect((await back(500)).status).toBe(201);
    expect(message(await back(1))).toBe("Only ₹0 can be given back: the caution money paid and any advance");
    // A return cancelled gives its caution money back to be returned again.
    const a = await account(s.token, asha.id);
    expect((await post(s.token, `/students/${asha.id}/refunds/${a.refunds[0].id}/cancel`, { reason: "Not given" })).status).toBe(200);
    expect((await back(1500)).status).toBe(201);
  });

  it("an advance goes back with the caution money, and the advance first", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    expect((await pay(s.token, asha.id, NEW_TOTAL + 1000, { advance: true })).status).toBe(201);
    const back = (amount: number) => post(s.token, `/students/${asha.id}/refunds`, { amount, paidOn: day(0), mode: "cash", note: "Back" });
    expect(message(await back(3001))).toBe("Only ₹3,000 can be given back: the caution money paid and any advance");
    const done = await back(3000);
    expect(done.status, JSON.stringify(done.body)).toBe(201);
    expect(done.body.data.totals).toMatchObject({ advance: 0, refunded: 3000 });
  });
});
