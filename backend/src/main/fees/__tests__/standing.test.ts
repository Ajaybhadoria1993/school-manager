import { describe, it, expect, beforeEach } from "vitest";
import { Types } from "mongoose";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { account, admit, feeSchool, pay } from "../../../test/fees";
import { feeStandingOf } from "../services/standing";

/** What a screen reads as "this child owes" (sending a result home) is the account's own figure, not a second reckoning. */
beforeEach(async () => {
  await seedSuperAdmin();
});

const standing = async (s: Awaited<ReturnType<typeof feeSchool>>, ids: string[]) => feeStandingOf(new Types.ObjectId(s.tenantId), new Types.ObjectId(s.yearId), ids.map((i) => new Types.ObjectId(i)));

describe("a child's fee standing", () => {
  it("is what the account says is due now and still to pay, and falls as the child pays", async () => {
    const s = await feeSchool();
    const child = await admit(s.token, s.c1, "Asha");
    const acc = await account(s.token, child.id);
    expect(acc.totals.dueNow).toBeGreaterThan(0);
    let now = (await standing(s, [child.id])).get(child.id)!;
    expect(now).toEqual({ dueNow: acc.totals.dueNow, due: acc.totals.due, hasAccount: true });

    // Pays part of it, then all of what is due now: the instalments still to come are not "due".
    expect((await pay(s.token, child.id, 100)).status).toBe(201);
    now = (await standing(s, [child.id])).get(child.id)!;
    expect(now.dueNow).toBe(acc.totals.dueNow - 100);
    expect((await pay(s.token, child.id, acc.totals.dueNow - 100)).status).toBe(201);
    now = (await standing(s, [child.id])).get(child.id)!;
    expect(now.dueNow).toBe(0);
    expect(now.due).toBeGreaterThan(0);
  });

  it("is nothing owed for a child of a class that asks no fees, and for a child never given an account", async () => {
    const s = await feeSchool();
    const free = await admit(s.token, s.c2, "Bina");
    const ghost = new Types.ObjectId().toString();
    const got = await standing(s, [free.id, ghost]);
    expect(got.get(free.id)!.dueNow).toBe(0);
    expect(got.get(ghost)).toEqual({ dueNow: 0, due: 0, hasAccount: false });
    expect((await standing(s, [])).size).toBe(0);
  });

  it("reads one school's children only", async () => {
    const a = await feeSchool("Sunrise Public School");
    const b = await feeSchool("Moonrise Public School");
    const child = await admit(a.token, a.c1, "Asha");
    await account(a.token, child.id);
    // School B asking about school A's child finds no account.
    expect((await standing(b, [child.id])).get(child.id)).toEqual({ dueNow: 0, due: 0, hasAccount: false });
  });
});
