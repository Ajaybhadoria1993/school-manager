import { Schema, model, models, type Model, type Types } from "mongoose";
import { LOG_KINDS, type LogKind } from "../constants";

/**
 * One failure (or unusual event) of one school on one Indian day, for the super admin's School health (docs/school-health.md). The same failure
 * again that day only counts up (`count`, `lastAt`), so a flood is one row. A platform record: it spans schools, and a failure outside any
 * school (the server starting, a job for every school) has no `tenantId`. Kept until the super admin deletes it.
 */
export interface ISchoolLog {
  /** The school's own record (not a medium's or branch's); null when it is about no one school. */
  tenantId: Types.ObjectId | null;
  kind: LogKind;
  /** Where it came from: "http", "whatsapp", "push", "razorpay", "login" ... */
  source: string;
  /** What happened, short. Never a password, token or key. */
  message: string;
  /** Where or about whom: "POST /api/v1/students", a template, an account. */
  detail: string | null;
  /** The same kind, source, message and detail: one row a day. */
  fingerprint: string;
  /** "2026-12-25", in India. */
  day: string;
  count: number;
  firstAt: Date;
  lastAt: Date;
}

const schoolLogSchema = new Schema<ISchoolLog>({
  tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", default: null },
  kind: { type: String, enum: LOG_KINDS, required: true },
  source: { type: String, required: true },
  message: { type: String, required: true },
  detail: { type: String, default: null },
  fingerprint: { type: String, required: true },
  day: { type: String, required: true },
  count: { type: Number, default: 1 },
  firstAt: { type: Date, required: true },
  lastAt: { type: Date, required: true },
});

schoolLogSchema.index({ tenantId: 1, fingerprint: 1, day: 1 }, { unique: true });
schoolLogSchema.index({ lastAt: -1 });
schoolLogSchema.index({ tenantId: 1, kind: 1, lastAt: -1 });

export const SchoolLog = (models.SchoolLog as Model<ISchoolLog>) ?? model<ISchoolLog>("SchoolLog", schoolLogSchema);
