import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { account, admit, day, feeSchool, NEW_TOTAL, pay, post, put, type Account } from "../../../test/fees";

/**
 * One student's year, step by step, through the real API (2026-12-07, owner: "1 rupee ka bhi idhar udhar nahi"): fees taken in parts with
 * paise, a discount of what is left, the yearly fee paid another way, a receipt cancelled, the rest paid, money given back. After every step
 * every total is checked to the paisa, and every wrong request is refused and changes nothing.
 *
 * Class 1 (test/fees.ts): admission fee 5,000 + caution money 2,000, tuition 20,000 in four instalments of 5,000, exam fee 600: 27,600.
 */
const message = (res: request.Response) => (res.body.details?.[0]?.message ?? res.body.message) as string;
const P = (n: number) => Math.round(n * 100);
/** The account's own sums agree with themselves: paid is the receipts, due is total less paid, every fee adds up. */
function books(a: Account) {
  const valid = a.payments.filter((p) => p.status === "valid");
  expect(P(a.totals.paid)).toBe(valid.reduce((s, p) => s + P(p.amount), 0));
  expect(P(a.totals.due)).toBe(P(a.totals.total) - P(a.totals.paid));
  expect(a.lines.reduce((s, l) => s + P(l.amount), 0)).toBe(P(a.totals.total) + P(a.totals.discount));
  for (const l of a.lines) {
    expect(P(l.net) + P(l.discount) + P(l.off)).toBe(P(l.amount));
    expect(P(l.due)).toBe(P(l.net) - P(l.paid));
    expect(l.due).toBeGreaterThanOrEqual(0);
  }
  return a;
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a student's year of fees, to the paisa", () => {
  it("parts with paise, discount of what is left, a new way of paying, a cancelled receipt, the rest, money given back", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    books(await account(s.token, asha.id));

    // 1. ₹9,000: the admission fees first (7,000), then ₹2,000 of instalment 1.
    let a = books((await pay(s.token, asha.id, 9000)).body.data.account);
    expect(a.totals).toMatchObject({ total: NEW_TOTAL, paid: 9000, due: 18600 });
    expect(a.lines.find((l) => l.name === "Instalment 1 of 4")).toMatchObject({ paid: 2000, due: 3000 });

    // 2. ₹1,500.50 more: the rest stays due on instalment 1.
    const second = await pay(s.token, asha.id, 1500.5, { mode: "upi", reference: "UPI-77" });
    a = books(second.body.data.account);
    expect(a.lines.find((l) => l.name === "Instalment 1 of 4")).toMatchObject({ paid: 3500.5, due: 1499.5 });
    expect(a.totals).toMatchObject({ paid: 10500.5, due: 17099.5 });

    // 3. 10% of what is left of the yearly fee (₹16,499.50): ₹1,650, fixed on this day.
    a = books((await put(s.token, `/students/${asha.id}/discount`, { mode: "percent", value: 10, on: "left", reason: "Sibling" })).body.data);
    expect(a.discount).toMatchObject({ on: "left", of: 16499.5, amount: 1650 });
    expect(a.totals).toMatchObject({ total: NEW_TOTAL - 1650, paid: 10500.5, due: 17099.5 - 1650 });
    expect(a.lines.filter((l) => l.kind === "yearly" && l.paid === 0 && l.discount > 0)).toHaveLength(3);

    // 4. The family pays the rest of the yearly fee (₹16,499.50, the part of instalment 1 not paid too: 2026-12-27) in two parts: owed and
    // paid do not change.
    const plan = await put(s.token, `/students/${asha.id}/plan`, { type: "custom", instalments: [{ dueDate: day(40), amount: 8249.75 }, { dueDate: day(100), amount: 8249.75 }] });
    expect(plan.status, JSON.stringify(plan.body)).toBe(200);
    a = books(plan.body.data);
    expect(a.totals).toMatchObject({ total: NEW_TOTAL - 1650, paid: 10500.5, due: 17099.5 - 1650, discount: 1650 });
    expect(a.lines.filter((l) => l.kind === "yearly").map((l) => [l.name, l.amount])).toEqual([["Instalment 1 of 3", 3500.5], ["Instalment 2 of 3", 8249.75], ["Instalment 3 of 3", 8249.75]]);

    // 5. The ₹1,500.50 receipt was wrong: cancelled, its money due again, the discount the same.
    a = books((await post(s.token, `/students/${asha.id}/payments/${second.body.data.receiptId}/cancel`, { reason: "Bounced" })).body.data);
    expect(a.totals).toMatchObject({ total: NEW_TOTAL - 1650, paid: 9000, due: NEW_TOTAL - 1650 - 9000, discount: 1650 });

    // 6. Wrong amounts are refused and change nothing.
    for (const [amount, said] of [
      [-5, "Enter an amount above 0"],
      [0.001, "Use at most two decimals (paise)"],
      ["abc", "Enter the amount"],
      [100000001, "That amount is too large"],
      [NEW_TOTAL - 1650 - 9000 + 0.01, `The amount is more than the ₹${(NEW_TOTAL - 1650 - 9000).toLocaleString("en-IN")} still to pay`],
    ] as const) {
      expect(message(await pay(s.token, asha.id, amount as number)), String(amount)).toBe(said);
    }
    expect(books(await account(s.token, asha.id)).totals.paid).toBe(9000);

    // 7. Everything that is left, to the paisa: nothing is due, every fee is paid.
    a = books((await pay(s.token, asha.id, NEW_TOTAL - 1650 - 9000)).body.data.account);
    expect(a.totals).toMatchObject({ due: 0, dueNow: 0, paid: NEW_TOTAL - 1650 });
    expect(a.lines.every((l) => l.status === "paid")).toBe(true);
    expect(message(await pay(s.token, asha.id, 1))).toBe("The amount is more than the ₹0 still to pay");

    // 8. Caution money given back; never more than was paid.
    expect(message(await post(s.token, `/students/${asha.id}/refunds`, { amount: NEW_TOTAL, paidOn: day(0), mode: "cash", note: "Too much" }))).toBe("Only ₹2,000 can be given back: the caution money paid and any advance");
    a = books((await post(s.token, `/students/${asha.id}/refunds`, { amount: 2000, paidOn: day(0), mode: "cash", note: "Caution money" })).body.data);
    expect(a.totals).toMatchObject({ paid: NEW_TOTAL - 1650, due: 0, refunded: 2000 });
  });

  it("the same payment sent twice (the network failed, the page tried again) makes one receipt, never two", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const key = "4b1d2c3e-0000-4000-8000-00000000a001";
    const first = await pay(s.token, asha.id, 3000, { key });
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    // Sent again: the same receipt comes back, nothing is added.
    const again = await pay(s.token, asha.id, 3000, { key });
    expect(again.status).toBe(201);
    expect(again.body.data.receiptId).toBe(first.body.data.receiptId);
    // Sent twice at the same moment: still one.
    const key2 = "4b1d2c3e-0000-4000-8000-00000000a002";
    const both = await Promise.all([pay(s.token, asha.id, 1000, { key: key2 }), pay(s.token, asha.id, 1000, { key: key2 })]);
    expect(both.map((r) => r.status)).toEqual([201, 201]);
    expect(both[0].body.data.receiptId).toBe(both[1].body.data.receiptId);
    let a = books(await account(s.token, asha.id));
    expect(a.payments).toHaveLength(2);
    expect(a.totals.paid).toBe(4000);
    // The same key with another amount is a mistake: refused, nothing added.
    const other = await pay(s.token, asha.id, 500, { key });
    expect(other.status).toBe(409);
    expect(message(other)).toBe(`This payment is already saved as receipt ${first.body.data.account.payments[0].number}`);
    // A new key is a new payment.
    expect((await pay(s.token, asha.id, 3000, { key: "4b1d2c3e-0000-4000-8000-00000000a003" })).status).toBe(201);
    a = books(await account(s.token, asha.id));
    expect(a.payments).toHaveLength(3);
    expect(a.totals.paid).toBe(7000);
    // A key that is not one is refused.
    expect(message(await pay(s.token, asha.id, 10, { key: "x" }))).toBe("Send the payment again from the page");
  });

  it("a discount bigger than what is left, a plan that does not add up, or a day outside the year is refused and changes nothing", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    await pay(s.token, asha.id, 17000);
    const before = books(await account(s.token, asha.id));
    const left = before.lines.filter((l) => l.kind === "yearly").reduce((sum, l) => sum + l.due, 0);
    expect(message(await put(s.token, `/students/${asha.id}/discount`, { mode: "amount", value: left + 1, reason: "Too much" }))).toBe(`Discount cannot be more than the ₹${left.toLocaleString("en-IN")} still to pay`);
    expect(message(await put(s.token, `/students/${asha.id}/discount`, { mode: "percent", value: 0, on: "left", reason: "Nothing" }))).toBe("Enter an amount above 0");
    expect(message(await put(s.token, `/students/${asha.id}/discount`, { mode: "percent", value: 10, on: "half", reason: "Odd" }))).toBe("Choose what the discount is taken of");
    const plan = (instalments: object[]) => put(s.token, `/students/${asha.id}/plan`, { type: "custom", instalments });
    expect(message(await plan([{ dueDate: day(40), amount: 1 }]))).toMatch(/^The instalments add up to ₹1, but/);
    expect(message(await plan([]))).toBe("Add at least one instalment");
    expect(message(await plan([{ dueDate: day(40), amount: 5 }, { dueDate: day(40), amount: 5 }]))).toBe("Each instalment needs its own date");
    expect(message(await plan([{ dueDate: day(400), amount: 100 }]))).toBe("Choose a day in 2026-2027");
    const after = books(await account(s.token, asha.id));
    expect(after.totals).toEqual(before.totals);
    expect(after.lines).toEqual(before.lines);
    expect(after.custom).toBe(false);
  });
});
