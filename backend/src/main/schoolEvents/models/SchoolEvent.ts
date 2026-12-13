import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { MAX_CHARGE, MAX_EVENT_NOTE, MAX_EVENT_TITLE, PARTICIPATION, type Participation } from "../constants";

/**
 * A program of the school (docs/events.md): the annual function, a picnic, a sports day. It belongs to a session, is for the whole school
 * (`classIds` empty) or some classes, and may ask `charge.amount` rupees of each child taking part; that money is the event's, never Fees'.
 */
export interface ISchoolEvent {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  title: string;
  /** "2026-12-20": the first day, and the last (the same for one day). */
  startDate: string;
  endDate: string;
  classIds: Types.ObjectId[];
  /** What the parents should know: the time, the dress, what to bring. */
  note: string | null;
  /** The sum asked of each child, and the day to pay by; null: nothing to pay. */
  charge: { amount: number; dueDate: string | null } | null;
  /** compulsory: every child of the classes; optional: the children whose parents say yes. */
  participation: Participation;
  createdBy: { userId: Types.ObjectId; name: string };
  createdAt: Date;
  updatedAt: Date;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

const schoolEventSchema = new Schema<ISchoolEvent>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true, immutable: true },
    title: { type: String, required: true, trim: true, maxlength: MAX_EVENT_TITLE },
    startDate: { type: String, required: true, match: DAY },
    endDate: { type: String, required: true, match: DAY },
    classIds: { type: [{ type: Schema.Types.ObjectId, ref: "SchoolClass" }], default: [] },
    note: { type: String, trim: true, maxlength: MAX_EVENT_NOTE, default: null },
    charge: {
      type: new Schema({ amount: { type: Number, required: true, min: 1, max: MAX_CHARGE }, dueDate: { type: String, match: DAY, default: null } }, { _id: false }),
      default: null,
    },
    participation: { type: String, enum: PARTICIPATION, required: true, default: "compulsory" },
    createdBy: { type: new Schema({ userId: { type: Schema.Types.ObjectId, required: true }, name: { type: String, required: true } }, { _id: false }), required: true },
  },
  { timestamps: true }
);
schoolEventSchema.plugin(tenantScope);
schoolEventSchema.index({ tenantId: 1, academicYearId: 1, startDate: 1 });
schoolEventSchema.index({ tenantId: 1, startDate: 1, endDate: 1 });

export const SchoolEvent = model<ISchoolEvent>("SchoolEvent", schoolEventSchema);
