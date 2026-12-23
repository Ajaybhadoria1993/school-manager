import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { account, admit, feeSchool, NEW_TOTAL, pay, post, put, type Account } from "../../../test/fees";

/**
 * 2026-12-22 (owner: "late fee panality ka option, collect fee window mein"): the cashier may add a late fee to ONE instalment while taking a
 * payment. It is its own fee line ("Late fine: Instalment 2 of 4") kept by the account whatever the school's automatic rule says, paid by
 * the same receipt, and the school may let it go. Class 1 (test/fees.ts): admission 5,000 + caution 2,000, tuition 4 x 5,000 (due 100 and 10
 * days ago, in 30 and 120 days), exam 600.
 */
const message = (res: request.Response) => (res.body.details?.[0]?.message ?? res.body.message) as string;
const line = (a: Account, name: string) => a.lines.find((l) => l.name === name);
const FINE = "Late fine: Instalment 2 of 4";

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a late fee added by the cashier with a payment", () => {
  it("becomes its own fee after the instalment, is paid by that receipt and stays on the account", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const two = line(await account(s.token, asha.id), "Instalment 2 of 4")!;

    // 7,000 admission + 5,000 + 5,000 instalments + 120 late fee.
    const res = await pay(s.token, asha.id, 17120, { lateFee: { lineId: two.id, amount: 120 } });
    expect(res.status, JSON.stringify(res.body)).toBe(201);

    const a = await account(s.token, asha.id);
    // The school sees who put it on (the name of whoever took the payment); the receipt does not say.
    expect(line(a, FINE)).toMatchObject({ kind: "fine", amount: 120, paid: 120, due: 0, status: "paid", addedBy: expect.stringMatching(/\S/) });
    expect(line(a, "Instalment 2 of 4")).toMatchObject({ addedBy: null });
    expect(line(a, "Instalment 2 of 4")).toMatchObject({ paid: 5000, due: 0 });
    expect(a.totals.total).toBe(NEW_TOTAL + 120);
    const receipt = (a.payments as { lines: { name: string; amount: number }[] }[])[0];
    expect(receipt.lines).toContainEqual(expect.objectContaining({ name: FINE, amount: 120 }));
  });

  it("an unpaid late fee stays asked, adds up on the same instalment and can be let go with a reason", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const two = line(await account(s.token, asha.id), "Instalment 2 of 4")!;

    // 12,000 clears admission and instalment 1; instalment 2 and its 120 late fee wait.
    await pay(s.token, asha.id, 12000, { lateFee: { lineId: two.id, amount: 120 } });
    let a = await account(s.token, asha.id);
    expect(line(a, FINE)).toMatchObject({ amount: 120, paid: 0, due: 120 });

    // 30 more late fee on the same instalment adds up; the 30 paid goes to the instalment first.
    await pay(s.token, asha.id, 30, { lateFee: { lineId: two.id, amount: 30 } });
    a = await account(s.token, asha.id);
    expect(a.lines.filter((l) => l.kind === "fine")).toHaveLength(1);
    expect(line(a, FINE)).toMatchObject({ amount: 150, paid: 0, due: 150 });

    // 5,000: the 4,970 left of the instalment, then 30 of the fine. Let go: only the 30 paid stays.
    await pay(s.token, asha.id, 5000);
    a = await account(s.token, asha.id);
    expect(line(a, FINE)).toMatchObject({ amount: 150, paid: 30, due: 120 });
    const fine = line(a, FINE)!;
    const gone = (await put(s.token, `/students/${asha.id}/fines/${fine.id}/waive`, { reason: "Was ill" })).body.data as Account;
    expect(line(gone, FINE)).toMatchObject({ amount: 30, due: 0 });
  });

  it("is started from the school's late-fine rule: the account carries it for the Collect fee window", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    expect((await account(s.token, asha.id)) as Account & { lateFine: unknown }).toMatchObject({ lateFine: null });
    const rule = { per: "day", amount: 10, graceDays: 5, max: 500 };
    await put(s.token, "/late-fine", { lateFine: rule });
    expect((await account(s.token, asha.id)) as Account & { lateFine: unknown }).toMatchObject({ lateFine: rule });
  });

  it("is refused for a fee that is paid, a fine, a fee that is not there or an amount of 0", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const a0 = await account(s.token, asha.id);
    const two = line(a0, "Instalment 2 of 4")!;
    await pay(s.token, asha.id, 17000, { lateFee: { lineId: two.id, amount: 100 } });
    const a = await account(s.token, asha.id);
    const fine = line(a, FINE)!;

    expect(message(await pay(s.token, asha.id, 10, { lateFee: { lineId: two.id, amount: 10 } }))).toBe("This fee is paid already, no late fee can be added");
    expect(message(await pay(s.token, asha.id, 10, { lateFee: { lineId: fine.id, amount: 10 } }))).toBe("A late fee cannot be added to a late fee");
    expect(message(await pay(s.token, asha.id, 10, { lateFee: { lineId: "64b64b64b64b64b64b64b64b", amount: 10 } }))).toBe("Choose the fee the late fee is for");
    expect(message(await pay(s.token, asha.id, 10, { lateFee: { lineId: two.id, amount: 0 } }))).toBe("Enter an amount above 0");
  });

  it("is refused for a fee that is not late on the day paid", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const three = line(await account(s.token, asha.id), "Instalment 3 of 4")!;
    expect(message(await pay(s.token, asha.id, 12100, { lateFee: { lineId: three.id, amount: 100 } }))).toBe("This fee is not late on that day");
  });

  it("goes with its fee: when the school's Change fees takes the fee away, an unpaid late fee goes too", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const two = line(await account(s.token, asha.id), "Instalment 2 of 4")!;
    await pay(s.token, asha.id, 12000, { lateFee: { lineId: two.id, amount: 120 } });
    let a = await account(s.token, asha.id);
    expect(line(a, FINE)).toMatchObject({ amount: 120, due: 120 });

    const kept = a.lines.filter((l) => l.kind !== "fine" && l.name !== "Instalment 2 of 4").map((l) => ({ id: l.id, name: l.name, dueDate: l.dueDate, amount: l.amount }));
    const res = await put(s.token, `/students/${asha.id}/lines`, { lines: kept });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    a = await account(s.token, asha.id);
    expect(line(a, "Instalment 2 of 4")).toBeUndefined();
    expect(line(a, FINE)).toBeUndefined();
  });

  it("stays asked when its receipt is cancelled (the school lets it go if it should not be), and the books add up", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const two = line(await account(s.token, asha.id), "Instalment 2 of 4")!;
    const taken = await pay(s.token, asha.id, 17120, { lateFee: { lineId: two.id, amount: 120 } });
    await post(s.token, `/students/${asha.id}/payments/${taken.body.data.receiptId}/cancel`, { reason: "Wrong student" });
    const a = await account(s.token, asha.id);
    expect(line(a, FINE)).toMatchObject({ amount: 120, paid: 0, due: 120 });
    expect(a.totals.paid).toBe(0);
    expect(a.totals.due).toBe(NEW_TOTAL + 120);
  });

  it("is refused where the school's automatic late fine is already on that fee", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    await put(s.token, "/late-fine", { lateFine: { per: "day", amount: 10, graceDays: 5, max: 500 } });
    const two = line(await account(s.token, asha.id), "Instalment 2 of 4")!;
    expect(message(await pay(s.token, asha.id, 17200, { lateFee: { lineId: two.id, amount: 100 } }))).toBe("A late fine is already on this fee");
  });
});
