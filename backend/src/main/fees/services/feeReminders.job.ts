import { Types } from "mongoose";
import { indiaNow } from "../../../utils/clock";
import { reportError } from "../../../utils/logger";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { Audience } from "../../notifications/services/audience";
import { NotificationService, type Message } from "../../notifications/services/notification.service";
import { Student } from "../../students/models/Student";
import { PromotionAfterService } from "../../students/services/promotionAfter.service";
import { fullName } from "../../students/services/shared";
import { Tenant } from "../../tenants/models/Tenant";
import { WhatsAppMessages } from "../../whatsapp/services/whatsappMessages";
import { DEFAULT_REMINDER } from "../constants";
import { FeeAccount, type IFeeAccount } from "../models/FeeAccount";
import { FeeReminder } from "../models/FeeReminder";
import { rupees, sumOf, type LineView } from "./accountCalc";
import { runningYear, syncAccounts } from "./accountSync";
import { FIGURE_FIELDS, figureOf } from "./accountView";
import { FeeReminderService } from "./feeReminder.service";
import { dueFacts } from "./feeWhatsApp.service";

/** Reminders go between 9 in the morning and 10 at night in India: a server that comes up late does not ring anyone at night. */
const FIRST_MINUTE = 9 * 60;
const LAST_MINUTE = 22 * 60;
const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / DAY_MS);
const SHORT_DAY = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const shortDay = (day: string) => SHORT_DAY.format(new Date(`${day}T00:00:00.000Z`));
const listed = (lines: LineView[]) => [...lines].sort((a, b) => a.dueDate.localeCompare(b.dueDate)).map((l) => `${l.name} ${rupees(l.due)} (${shortDay(l.dueDate)})`).join(", ");

/**
 * The fee reminder (docs/fees.md), once a day for each school: the accounts are brought up to date, and each child's parents hear of what
 * falls due in a few days, or (every few days) of what is still unpaid. One line for each child. The server asks `runDue` every few minutes.
 * A child who waits for the result of the last class is asked only for what earlier years left (2026-12-30): the new year's fees are there
 * from its first day, and whoever passed has nothing to pay of them.
 */
export class FeeReminderJob {
  /** Every running school that has not had today's reminders. One school's failure does not stop the others. */
  static async runDue(): Promise<void> {
    const { date, minutes } = indiaNow();
    if (minutes < FIRST_MINUTE || minutes >= LAST_MINUTE) return;
    const schools = await Tenant.find({ approvalStatus: "approved", isActive: true }).select("_id parentTenantId").lean();
    const open = new Set(schools.map((s) => s._id.toString()));
    for (const school of schools) {
      // A medium of a school that is switched off is off too.
      if (school.parentTenantId && !open.has(school.parentTenantId.toString())) continue;
      const tenantId = school._id.toString();
      try {
        if (await FeeReminderJob.claim(school._id, date)) await FeeReminderJob.send(tenantId, date);
      } catch (err) {
        reportError(err, { source: "feeReminders", tenantId });
      }
    }
  }

  /** Takes today for this school; false when it was taken already (by an earlier run, or another server at the same moment). */
  private static async claim(tenantId: Types.ObjectId, date: string): Promise<boolean> {
    try {
      // A school that never chose keeps the usual reminder: the record made here must not switch it off.
      const done = await FeeReminder.updateOne({ tenantId, lastRunOn: { $ne: date } }, { $set: { lastRunOn: date }, $setOnInsert: { ...DEFAULT_REMINDER } }, { upsert: true });
      return done.modifiedCount + done.upsertedCount > 0;
    } catch (err) {
      // The school's record exists with today on it: the insert the upsert tried meets the unique index.
      if ((err as { code?: number }).code === 11000) return false;
      throw err;
    }
  }

  /** This school's reminders of one day. */
  static async send(tenantId: string, date: string): Promise<void> {
    const school = new Types.ObjectId(tenantId);
    const year = await runningYear(school);
    if (!year) return;
    await syncAccounts(school, year);
    const { beforeDays, everyDays } = await FeeReminderService.get(tenantId);
    if (!beforeDays && !everyDays) return;

    // Earlier years' dues are asked for too.
    const [studentIds, yearIds] = await Promise.all([FeeAccount.distinct("studentId", { tenantId: school }), FeeAccount.distinct("academicYearId", { tenantId: school })]);
    if (studentIds.length === 0) return;
    // An earlier year's fee says its year: "Instalment 1 of 2" is otherwise on both.
    const years = await AcademicYear.find({ tenantId: school, _id: { $in: yearIds } }).select("name").lean();
    const yearName = new Map(years.filter((y) => !y._id.equals(year._id)).map((y) => [y._id.toString(), y.name]));
    const named = (account: IFeeAccount, lines: LineView[]) => {
      const other = yearName.get(account.academicYearId.toString());
      return other ? lines.map((l) => ({ ...l, name: `${l.name} (${other})` })) : lines;
    };
    const students = await Student.find({ tenantId: school, status: "active", _id: { $in: studentIds } })
      .select("firstName lastName admissionDate")
      .sort({ firstName: 1, lastName: 1 })
      .lean();
    // One account at a time, keeping only the fees still unpaid: the school's whole fee history does not have to be in memory.
    const studentById = new Map(students.map((s) => [s._id.toString(), s]));
    const unpaidOf = new Map<string, LineView[]>();
    const maybeGone = await PromotionAfterService.maybeGone(tenantId);
    const accounts = FeeAccount.find({ tenantId: school }).select(FIGURE_FIELDS).lean<IFeeAccount>().cursor({ batchSize: 200 });
    for await (const account of accounts as AsyncIterable<IFeeAccount>) {
      const key = account.studentId.toString();
      const student = studentById.get(key);
      if (!student) continue;
      const notYet = maybeGone.has(key) && account.academicYearId.equals(year._id);
      const unpaid = named(account, figureOf(account, student, date).lines).filter((l) => l.due > 0 && !(notYet && l.kind !== "previous"));
      if (unpaid.length > 0) unpaidOf.set(key, [...(unpaidOf.get(key) ?? []), ...unpaid]);
    }

    const found = students.flatMap((student) => {
      const lines = unpaidOf.get(student._id.toString()) ?? [];
      const soon = beforeDays ? lines.filter((l) => l.status === "upcoming" && daysBetween(date, l.dueDate) === beforeDays) : [];
      const owed = lines.filter((l) => l.status !== "upcoming");
      // Counted from the due date, or from the day the fee was written when that is later.
      const again =
        !!everyDays &&
        owed.some((l) => {
          const days = daysBetween(l.since > l.dueDate ? l.since : l.dueDate, date);
          return days > 0 && days % everyDays === 0;
        });
      return again || soon.length > 0 ? [{ student, soon, owed: again ? owed : [] }] : [];
    });
    if (found.length === 0) return;

    const parents = await Audience.parentsOf(
      tenantId,
      found.map((f) => f.student._id.toString())
    );
    for (const { student, soon, owed } of found) {
      const id = student._id.toString();
      const asked = owed.length > 0 ? owed : soon;
      // WhatsApp goes by the guardian's mobile, so a parent who never opened the app is reached too.
      WhatsAppMessages.feeDue(tenantId, dueFacts(id, asked));
      const to = parents.get(id) ?? [];
      if (to.length === 0) continue;
      const name = fullName(student);
      const message: Message = {
        to,
        kind: owed.length > 0 ? "fees.pending" : "fees.due",
        title: `${owed.length > 0 ? "Fee pending" : "Fee due soon"} for ${name}: ${rupees(sumOf(asked.map((l) => ({ amount: l.due }))))}`,
        body: listed([...asked, ...(owed.length > 0 ? soon : [])]),
        link: `/my-children/${id}`,
        childId: id,
      };
      // Sent one child at a time: a parent of two hears of both.
      await NotificationService.send(tenantId, null, [message]);
    }
  }
}

/** Looks every few minutes for schools that have not had today's fee reminders. Returns how to stop. */
export function startFeeReminders(everyMs = 5 * 60_000): () => void {
  let running = false;
  const tick = () => {
    if (running) return;
    running = true;
    FeeReminderJob.runDue()
      .catch((err) => reportError(err, { source: "feeReminders" }))
      .finally(() => (running = false));
  };
  const timer = setInterval(tick, everyMs);
  timer.unref();
  tick();
  return () => clearInterval(timer);
}
