import { Types } from "mongoose";
import { DEFAULT_REMINDER } from "../constants";
import { FeeReminder } from "../models/FeeReminder";
import type { LateFineInput, ReminderInput } from "../schemas/fees.schemas";
import { lateFineRule } from "./fines";

/**
 * The school's fee reminder (docs/fees.md): some days before a due date, then every so many days until the fee is paid. This keeps the
 * school's choice; feeReminders.job.ts sends them.
 */
export class FeeReminderService {
  static async get(tenantId: string): Promise<ReminderInput> {
    const saved = await FeeReminder.findOne({ tenantId: new Types.ObjectId(tenantId) }).lean();
    if (!saved) return { ...DEFAULT_REMINDER };
    return { beforeDays: saved.beforeDays ?? null, everyDays: saved.everyDays ?? null };
  }

  /** The late fine switched on (how it is counted) or off (null). Every account shows it the next time it is read. */
  static async saveLateFine(tenantId: string, input: LateFineInput) {
    const school = new Types.ObjectId(tenantId);
    // A school that never chose keeps the usual reminder: the record made here must not switch it off.
    await FeeReminder.updateOne({ tenantId: school }, { $set: { lateFine: input.lateFine }, $setOnInsert: { ...DEFAULT_REMINDER } }, { upsert: true, runValidators: true });
    return { lateFine: await lateFineRule(school) };
  }

  static async save(tenantId: string, input: ReminderInput): Promise<ReminderInput> {
    const school = new Types.ObjectId(tenantId);
    await FeeReminder.updateOne({ tenantId: school }, { $set: input, $setOnInsert: { tenantId: school } }, { upsert: true, runValidators: true });
    return FeeReminderService.get(tenantId);
  }
}
