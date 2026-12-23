import { beforeEach, describe, expect, it } from "vitest";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { account, admit, feeSchool, NEW_TOTAL, pay, post } from "../../../test/fees";

/**
 * 2026-12-22 (owner: the receipt of 3000 must not say everything is paid): each receipt carries where the session stood RIGHT AFTER that
 * payment (`after`): what is paid and due so far, the advance, and what is left on each fee the receipt paid. A later payment never
 * changes an earlier receipt. Class 1 (test/fees.ts): admission 5,000 + caution 2,000, tuition 4 x 5,000, exam 600 = 27,600.
 */
type After = { paid: number; due: number; advance: number; now: number; next: { amount: number } | null };
type Receipt = { id: string; amount: number; advance: number; after: After; lines: { name: string; amount: number; left: number }[] };
const receipts = (a: { payments: unknown[] }) => a.payments as Receipt[];

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("what a receipt says about the account right after its payment", () => {
  it("a part payment says what is left on that fee; a later payment does not change an earlier receipt", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");

    // 9,000: the admission fees (7,000), then 2,000 of instalment 1 (5,000).
    await pay(s.token, asha.id, 9000);
    // 1,500 more: all of it on instalment 1.
    await pay(s.token, asha.id, 1500);

    const [first, second] = receipts(await account(s.token, asha.id));
    expect(first.after).toMatchObject({ paid: 9000, due: NEW_TOTAL - 9000, advance: 0 });
    expect(first.lines.find((l) => l.name === "Instalment 1 of 4")).toMatchObject({ amount: 2000, left: 3000 });
    expect(first.lines.find((l) => l.name === "Admission fee")).toMatchObject({ amount: 5000, left: 0 });

    expect(second.after).toMatchObject({ paid: 10500, due: NEW_TOTAL - 10500, advance: 0 });
    expect(second.lines).toEqual([expect.objectContaining({ name: "Instalment 1 of 4", amount: 1500, left: 1500 })]);
  });

  it("money over what is owed, kept as advance, shows on that receipt and on no earlier one", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    await pay(s.token, asha.id, 10000);
    const rest = await pay(s.token, asha.id, NEW_TOTAL - 10000 + 400, { advance: true });
    expect(rest.status, JSON.stringify(rest.body)).toBe(201);

    const [first, last] = receipts(await account(s.token, asha.id));
    expect(first.after).toMatchObject({ paid: 10000, due: NEW_TOTAL - 10000, advance: 0 });
    expect(last.after).toMatchObject({ paid: NEW_TOTAL, due: 0, advance: 400, now: 0, next: null });
  });

  it("a cancelled receipt does not count in the receipts after it", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const one = await pay(s.token, asha.id, 3000);
    await pay(s.token, asha.id, 1000);
    await post(s.token, `/students/${asha.id}/payments/${one.body.data.receiptId}/cancel`, { reason: "Wrong" });

    const [, second] = receipts(await account(s.token, asha.id));
    expect(second.after).toMatchObject({ paid: 1000, due: NEW_TOTAL - 1000 });
  });
});
