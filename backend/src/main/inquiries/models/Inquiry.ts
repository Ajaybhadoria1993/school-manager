import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { INQUIRY_SOURCES, INQUIRY_STATUSES, MAX_CHILDREN, MAX_NAME, MAX_NOTE, MAX_SHORT, type InquirySource, type InquiryStatus } from "../constants";

export interface IFollowUp {
  _id: Types.ObjectId;
  at: Date;
  by: { userId: Types.ObjectId; name: string };
  note: string;
  /** The status the inquiry had after this talk, so the history reads as it happened. */
  status: InquiryStatus;
}

/**
 * One child the family asks about (2026-12-29, the owner: a parent with more than one child writes them all in one inquiry). Each child is
 * admitted on their own: `admittedStudentId` and `admittedAt` once they are.
 */
export interface IInquiryChild {
  _id: Types.ObjectId;
  name: string;
  dob: string | null;
  gender: "male" | "female" | "other" | null;
  /** The class they ask for: its id when the school has it, always its name as it was then. */
  classId: Types.ObjectId | null;
  className: string | null;
  previousSchool: string | null;
  admittedStudentId: Types.ObjectId | null;
  admittedAt: Date | null;
}

/**
 * One family's inquiry about admission (docs/inquiries.md). The number runs per school (INQ-0001) so a call can be found again by it. The session asked
 * for is plain text ("2027-2028"): an inquiry is about a future admission and goes on from one session to the next, so it is year-free (see
 * YEAR_FREE_MODELS). It is never deleted: a family that does not come is "Not interested". The family is talked to once for all its children, so
 * the status, the next follow-up and the talks are the inquiry's; it is Admitted once every child is.
 */
export interface IInquiry {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  seq: number;
  number: string;
  parentName: string;
  mobile: string;
  email: string | null;
  children: IInquiryChild[];
  session: string | null;
  source: InquirySource;
  notes: string | null;
  status: InquiryStatus;
  /** The next day to ring them, "YYYY-MM-DD", or null. */
  nextFollowUp: string | null;
  followUps: IFollowUp[];
  createdBy: { userId: Types.ObjectId; name: string };
  createdAt: Date;
  updatedAt: Date;
}

const personSchema = new Schema({ userId: { type: Schema.Types.ObjectId, required: true }, name: { type: String, required: true } }, { _id: false });
const followUpSchema = new Schema<IFollowUp>({
  at: { type: Date, required: true },
  by: { type: personSchema, required: true },
  note: { type: String, required: true, trim: true, maxlength: MAX_NOTE },
  status: { type: String, enum: INQUIRY_STATUSES, required: true },
});
const childSchema = new Schema<IInquiryChild>({
  name: { type: String, required: true, trim: true, maxlength: MAX_NAME },
  dob: { type: String, default: null },
  gender: { type: String, enum: ["male", "female", "other", null], default: null },
  classId: { type: Schema.Types.ObjectId, ref: "SchoolClass", default: null },
  className: { type: String, default: null, trim: true, maxlength: MAX_SHORT },
  previousSchool: { type: String, default: null, trim: true, maxlength: 120 },
  admittedStudentId: { type: Schema.Types.ObjectId, ref: "Student", default: null },
  admittedAt: { type: Date, default: null },
});

const inquirySchema = new Schema<IInquiry>(
  {
    seq: { type: Number, required: true, min: 1, immutable: true },
    number: { type: String, required: true, immutable: true },
    parentName: { type: String, required: true, trim: true, maxlength: MAX_NAME },
    mobile: { type: String, required: true, trim: true },
    email: { type: String, default: null, trim: true, lowercase: true, maxlength: 120 },
    children: {
      type: [childSchema],
      validate: { validator: (v: unknown[]) => v.length >= 1 && v.length <= MAX_CHILDREN, message: `An inquiry is about 1 to ${MAX_CHILDREN} children` },
    },
    session: { type: String, default: null, trim: true, maxlength: 20 },
    source: { type: String, enum: INQUIRY_SOURCES, required: true },
    notes: { type: String, default: null, trim: true, maxlength: MAX_NOTE },
    status: { type: String, enum: INQUIRY_STATUSES, default: "new" },
    nextFollowUp: { type: String, default: null },
    followUps: { type: [followUpSchema], default: [] },
    createdBy: { type: personSchema, required: true, immutable: true },
  },
  { timestamps: true }
);

inquirySchema.plugin(tenantScope);
// The next number is "the highest so far + 1": two written at once cannot both have it.
inquirySchema.index({ tenantId: 1, seq: 1 }, { unique: true, name: "one_inquiry_per_number" });
inquirySchema.index({ tenantId: 1, status: 1, nextFollowUp: 1 });
inquirySchema.index({ tenantId: 1, mobile: 1 });

export const Inquiry = model<IInquiry>("Inquiry", inquirySchema);
