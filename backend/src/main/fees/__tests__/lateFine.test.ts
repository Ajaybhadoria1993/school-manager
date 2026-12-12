import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { addColleague } from "../../../test/schools";
import { account, admit, auth, day, feeSchool, get, NEW_TOTAL, pay, put, type Account } from "../../../test/fees";

/**
 * The late fine (2026-12-07, owner: "optional rakho; din, mahine ya saal ke hisaab se"). Off until the school switches it on; then each fee paid
 * late or unpaid after its date (and the days of grace) has a fine line that grows until the fee is paid, up to the most.
 *
 * Class 1 (test/fees.ts): admission fee 5,000 + caution money 2,000, tuition 20,000 in four instalments of 5,000 (due 100 and 10 days ago, in
 * 30 and 120 days), exam fee 600: 27,600. Asha joined 140 days ago.
 */
const message = (res: request.Response) => (res.body.details?.[0]?.message ?? res.body.message) as string;
const P = (n: number) => Math.round(n * 100);
const fines = (a: Account) => a.lines.filter((l) => l.kind === "fine");
const fineOf = (a: Account, fee: string) => a.lines.find((l) => l.name === `Late fine: ${fee}`);
const RULE = { per: "day", amount: 10, graceDays: 5, max: 500 };

function books(a: Account) {
  expect(P(a.totals.due)).toBe(P(a.totals.total) - P(a.totals.paid));
  expect(a.lines.reduce((s, l) => s + P(l.amount), 0)).toBe(P(a.totals.total) + P(a.totals.discount));
  for (const l of a.lines) expect(P(l.due)).toBe(P(l.net) - P(l.paid));
  return a;
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("the late fine", () => {
  it("is off until the school switches it on, then counts each late fee by the day, up to the most", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    expect(fines(await account(s.token, asha.id))).toEqual([]);
    expect((await get(s.token, "/structure")).body.data.lateFine).toBeNull();

    const saved = await put(s.token, "/late-fine", { lateFine: RULE });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body.data.lateFine).toEqual(RULE);
    expect((await get(s.token, "/structure")).body.data.lateFine).toEqual(RULE);

    const a = books(await account(s.token, asha.id));
    // Instalment 2: 10 days late, 5 of grace: ₹50. Instalment 1: 100 days late: ₹950, held at ₹500. Not yet due: no fine.
    expect(fineOf(a, "Instalment 2 of 4")).toMatchObject({ amount: 50, due: 50, dueDate: day(-4) });
    expect(fineOf(a, "Instalment 1 of 4")).toMatchObject({ amount: 500 });
    expect(fineOf(a, "Instalment 3 of 4")).toBeUndefined();
    expect(a.totals.total).toBe(NEW_TOTAL + fines(a).reduce((sum, l) => sum + l.amount, 0));
  });

  it("is paid like a fee; a discount never falls on it; Change fees leaves it; switched off, only fines with money stay", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    await put(s.token, "/late-fine", { lateFine: RULE });
    let a = books(await account(s.token, asha.id));
    const fineTotal = fines(a).reduce((sum, l) => sum + l.amount, 0);

    a = books((await put(s.token, `/students/${asha.id}/discount`, { mode: "amount", value: 1000, reason: "Sibling" })).body.data);
    expect(fines(a).every((l) => l.discount === 0)).toBe(true);
    expect(fines(a).reduce((sum, l) => sum + l.amount, 0)).toBe(fineTotal);

    // Everything owed now, fines with it, oldest first.
    a = books((await pay(s.token, asha.id, a.totals.dueNow)).body.data.account);
    expect(fines(a).every((l) => l.status === "paid")).toBe(true);

    // The school's own fees, written without the fines: the fines stay.
    const own = a.lines.filter((l) => l.kind !== "fine").map((l) => ({ id: l.id, name: l.name, dueDate: l.dueDate, amount: l.amount }));
    a = books((await put(s.token, `/students/${asha.id}/lines`, { lines: own })).body.data);
    expect(fines(a).reduce((sum, l) => sum + l.amount, 0)).toBe(fineTotal);

    // Off: the fines paid stay (the money is on them), nothing new is asked.
    await put(s.token, "/late-fine", { lateFine: null });
    a = books(await account(s.token, asha.id));
    expect(fines(a).reduce((sum, l) => sum + l.amount, 0)).toBe(fineTotal);
    expect(a.totals.due).toBe(a.lines.filter((l) => l.kind !== "fine").reduce((sum, l) => sum + l.due, 0));
  });

  it("can be let go by the school, with a reason; it does not come back", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    await put(s.token, "/late-fine", { lateFine: RULE });
    const a = books(await account(s.token, asha.id));
    const fine = fineOf(a, "Instalment 2 of 4")!;
    const reception = await addColleague(s.tenantId, "management");
    await request(app).put("/api/v1/permissions/management").set(auth(s.token)).send({ permissions: ["fees.collect"] });
    expect((await put(reception, `/students/${asha.id}/fines/${fine.id}/waive`, { reason: "Was ill" })).status).toBe(403);
    expect(message(await put(s.token, `/students/${asha.id}/fines/${fine.id}/waive`, { reason: "" }))).toBe("Say why the fine is let go");
    const after = books((await put(s.token, `/students/${asha.id}/fines/${fine.id}/waive`, { reason: "Was ill" })).body.data);
    expect(fineOf(after, "Instalment 2 of 4")).toBeUndefined();
    expect(after.waivedFines).toEqual([expect.objectContaining({ reason: "Was ill" })]);
    expect(fineOf(books(await account(s.token, asha.id)), "Instalment 2 of 4")).toBeUndefined();
    expect((await put(s.token, `/students/${asha.id}/fines/${fine.id}/waive`, { reason: "Again" })).body.code).toBe("FEE_FINE_NOT_FOUND");
    // The fine of another fee still stands.
    expect(fineOf(after, "Instalment 1 of 4")).toMatchObject({ amount: 500 });
  });

  it("refuses a rule that is not one, and anyone who may not change fees", async () => {
    const s = await feeSchool();
    expect(message(await put(s.token, "/late-fine", { lateFine: { ...RULE, per: "week" } }))).toBe("Choose day, month or year");
    expect(message(await put(s.token, "/late-fine", { lateFine: { ...RULE, amount: 0 } }))).toBe("Enter an amount above 0");
    expect(message(await put(s.token, "/late-fine", { lateFine: { ...RULE, graceDays: 400 } }))).toBe("At most 365 days");
    // A most below one fine would charge nothing, ever (QA 2026-12-12).
    expect(message(await put(s.token, "/late-fine", { lateFine: { ...RULE, max: 5 } }))).toBe("The most cannot be less than one fine (₹10)");
    expect(message(await put(s.token, "/late-fine", { lateFine: { ...RULE, max: 0 } }))).toBe("The most cannot be less than one fine (₹10)");
    expect((await put(s.token, "/late-fine", { lateFine: { ...RULE, max: 10 } })).status).toBe(200);
    expect((await put(s.token, "/late-fine", { lateFine: { ...RULE, max: null } })).status).toBe(200);
    const teacher = await addColleague(s.tenantId, "teacher");
    expect((await put(teacher, "/late-fine", { lateFine: RULE })).status).toBe(403);
  });
});
