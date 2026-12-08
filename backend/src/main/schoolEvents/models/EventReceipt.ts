import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { EVENT_PAY_MODES, MAX_PAY_NOTE, MAX_REASON, MAX_REFERENCE, type EventPayMode } from "../constants";

interface IPerson {
  userId: Types.ObjectId;
  name: string;
}

/**
 * Money a child's family gave for an event (docs/events.md), taken at the office. Numbered per school and session (EV/2026-2027/0001), its own
 * series: it is not a fee receipt. Never deleted: a wrong one is cancelled with a reason and stays crossed out.
 */
export interface IEventReceipt {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  eventId: Types.ObjectId;
  studentId: Types.ObjectId;
  seq: number;
  number: string;
  /** "2026-12-07": the day it was paid. */
  paidOn: string;
  amount: number;
  mode: EventPayMode;
  reference: string | null;
  note: string | null;
  /** The event's name and the child's name as they were then. */
  eventTitle: string;
  studentName: string;
  receivedBy: IPerson;
  cancelled: { at: Date; by: IPerson; reason: string } | null;
  createdAt: Date;
  updatedAt: Date;
}

const personSchema = new Schema<IPerson>({ userId: { type: Schema.Types.ObjectId, required: true }, name: { type: String, required: true } }, { _id: false });

const receiptSchema = new Schema<IEventReceipt>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true, immutable: true },
    eventId: { type: Schema.Types.ObjectId, ref: "SchoolEvent", required: true, immutable: true },
    studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true, immutable: true },
    seq: { type: Number, required: true, min: 1, immutable: true },
    number: { type: String, required: true, immutable: true },
    paidOn: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    amount: { type: Number, required: true, min: 1 },
    mode: { type: String, enum: EVENT_PAY_MODES, required: true },
    reference: { type: String, trim: true, maxlength: MAX_REFERENCE, default: null },
    note: { type: String, trim: true, maxlength: MAX_PAY_NOTE, default: null },
    eventTitle: { type: String, required: true },
    studentName: { type: String, required: true },
    receivedBy: { type: personSchema, required: true },
    cancelled: {
      type: new Schema({ at: { type: Date, required: true }, by: { type: personSchema, required: true }, reason: { type: String, required: true, maxlength: MAX_REASON } }, { _id: false }),
      default: null,
    },
  },
  { timestamps: true }
);
receiptSchema.plugin(tenantScope);
receiptSchema.index({ tenantId: 1, academicYearId: 1, seq: 1 }, { unique: true });
receiptSchema.index({ tenantId: 1, eventId: 1, studentId: 1 });
receiptSchema.index({ tenantId: 1, paidOn: 1 });

export const EventReceipt = model<IEventReceipt>("EventReceipt", receiptSchema);
