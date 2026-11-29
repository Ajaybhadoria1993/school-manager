import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { account, admit, auth, day, feeSchool, pay, put } from "../../../test/fees";
import { clock, instantAt } from "../../../utils/clock";
import { Notification } from "../../notifications/models/Notification";
import { FeeReminder } from "../models/FeeReminder";
import { FeeReminderJob } from "../services/feeReminders.job";

/**
 * The fee reminder as it is sent (docs/fees.md): to the parent's bell, so many days before a due date and then every so many days while
 * something is unpaid. A due date only reminds; nothing extra is charged.
 */
const LOGIN = "Sch00l@Login1";

beforeEach(async () => {
  await seedSuperAdmin();
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** Asha with a parent who can sign in; the reminder 5 days before, then every 7 days. */
async function withParent() {
  const s = await feeSchool();
  const asha = await admit(s.token, s.c1, "Asha");
  const login = await request(app).post(`/api/v1/students/guardians/${asha.guardians[0].id}/login`).set(auth(s.token)).send({ username: "sun.parent", password: LOGIN });
  expect(login.status, JSON.stringify(login.body)).toBeLessThan(300);
  // The account exists from today, as when the school first opens the fees.
  await account(s.token, asha.id);
  return { ...s, asha };
}
const bell = (tenantId: string) => Notification.find({ tenantId, kind: { $in: ["fees.due", "fees.pending"] } }).sort({ _id: 1 }).lean();

describe("the fee reminder", () => {
  it("tells the parent a few days before a due date", async () => {
    const s = await withParent();
    await FeeReminderJob.send(s.tenantId, day(25));
    const sent = await bell(s.tenantId);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ kind: "fees.due", link: `/my-children/${s.asha.id}` });
    expect(sent[0].title).toBe("Fee due soon for Asha Verma: ₹5,600");
    expect(sent[0].body).toContain("Instalment 3 of 4");
    expect(sent[0].body).toContain("Exam fee");
    expect(sent[0].childId!.toString()).toBe(s.asha.id);
  });

  it("then every few days while something is unpaid, and not on the days between", async () => {
    const s = await withParent();
    await FeeReminderJob.send(s.tenantId, day(8));
    expect(await bell(s.tenantId)).toHaveLength(0);
    await FeeReminderJob.send(s.tenantId, day(7));
    const sent = await bell(s.tenantId);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ kind: "fees.pending", title: "Fee pending for Asha Verma: ₹17,000" });
  });

  it("says nothing once everything is paid, or when the school turned the reminder off", async () => {
    const s = await withParent();
    await put(s.token, "/reminder", { beforeDays: null, everyDays: null });
    await FeeReminderJob.send(s.tenantId, day(7));
    await put(s.token, "/reminder", { beforeDays: 5, everyDays: 7 });
    await pay(s.token, s.asha.id, 27600);
    await FeeReminderJob.send(s.tenantId, day(7));
    await FeeReminderJob.send(s.tenantId, day(25));
    expect(await bell(s.tenantId)).toHaveLength(0);
  });

  it("gives a parent of two children one line for each", async () => {
    const s = await withParent();
    const bina = await admit(s.token, s.c1, "Bina", day(-140), {
      guardians: [{ guardianId: s.asha.guardians[0].id, name: "Parent of Asha", mobile: s.asha.guardians[0].mobile, relation: "Father", isPrimary: true }],
    });
    await account(s.token, bina.id);
    await FeeReminderJob.send(s.tenantId, day(7));
    expect((await bell(s.tenantId)).map((n) => n.title)).toEqual(["Fee pending for Asha Verma: ₹17,000", "Fee pending for Bina Verma: ₹17,000"]);
  });

  it("runs once a day, between 9 in the morning and 10 at night, keeping the school's choice", async () => {
    const s = await withParent();
    const at = (minutes: number) => vi.spyOn(clock, "now").mockReturnValue(instantAt(day(7), minutes));
    at(8 * 60);
    await FeeReminderJob.runDue();
    at(22 * 60);
    await FeeReminderJob.runDue();
    expect(await bell(s.tenantId)).toHaveLength(0);
    at(10 * 60);
    await FeeReminderJob.runDue();
    await FeeReminderJob.runDue();
    expect(await bell(s.tenantId)).toHaveLength(1);
    // The school never saved a reminder: the usual one is still its choice.
    expect(await FeeReminder.findOne({ tenantId: s.tenantId }).lean()).toMatchObject({ beforeDays: 5, everyDays: 7, lastRunOn: day(7) });
  });
});
