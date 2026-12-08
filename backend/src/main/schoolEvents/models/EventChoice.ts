import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

/** Whether a child takes part in an optional event, as the parents told the office (docs/events.md). No row: not asked yet. */
export interface IEventChoice {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  eventId: Types.ObjectId;
  studentId: Types.ObjectId;
  joining: boolean;
  by: { userId: Types.ObjectId; name: string };
  createdAt: Date;
  updatedAt: Date;
}

const choiceSchema = new Schema<IEventChoice>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true, immutable: true },
    eventId: { type: Schema.Types.ObjectId, ref: "SchoolEvent", required: true, immutable: true },
    studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true, immutable: true },
    joining: { type: Boolean, required: true },
    by: { type: new Schema({ userId: { type: Schema.Types.ObjectId, required: true }, name: { type: String, required: true } }, { _id: false }), required: true },
  },
  { timestamps: true }
);
choiceSchema.plugin(tenantScope);
choiceSchema.index({ tenantId: 1, eventId: 1, studentId: 1 }, { unique: true });

export const EventChoice = model<IEventChoice>("EventChoice", choiceSchema);
