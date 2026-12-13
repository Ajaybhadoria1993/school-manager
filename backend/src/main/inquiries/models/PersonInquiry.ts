import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { MAX_NAME, MAX_NOTE, MAX_SHORT, PERSON_KINDS, type PersonKind } from "../constants";

/**
 * A teacher or a staff member who came looking for work, or anyone who came for something else (docs/inquiries.md). The school keeps who they are
 * and what they came for, so it can call them later. The resume's file is kept apart (InquiryResume), so a list never carries it; this record has only
 * its name and size. Year-free (a person who came is the same in any session); never deleted.
 */
export interface IPersonInquiry {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  kind: PersonKind;
  name: string;
  mobile: string;
  email: string | null;
  /** What they came for: the subject of a teacher, the work of a staff member, the reason of anyone else. */
  wants: string | null;
  notes: string | null;
  resume: { fileName: string; size: number; uploadedAt: Date } | null;
  createdBy: { userId: Types.ObjectId; name: string };
  createdAt: Date;
  updatedAt: Date;
}

const personSchema = new Schema({ userId: { type: Schema.Types.ObjectId, required: true }, name: { type: String, required: true } }, { _id: false });
const resumeSchema = new Schema({ fileName: { type: String, required: true }, size: { type: Number, required: true }, uploadedAt: { type: Date, required: true } }, { _id: false });

const personInquirySchema = new Schema<IPersonInquiry>(
  {
    kind: { type: String, enum: PERSON_KINDS, required: true },
    name: { type: String, required: true, trim: true, maxlength: MAX_NAME },
    mobile: { type: String, required: true, trim: true },
    email: { type: String, default: null, trim: true, lowercase: true, maxlength: 120 },
    wants: { type: String, default: null, trim: true, maxlength: MAX_SHORT },
    notes: { type: String, default: null, trim: true, maxlength: MAX_NOTE },
    resume: { type: resumeSchema, default: null },
    createdBy: { type: personSchema, required: true, immutable: true },
  },
  { timestamps: true }
);

personInquirySchema.plugin(tenantScope);
personInquirySchema.index({ tenantId: 1, kind: 1, createdAt: -1 });

export const PersonInquiry = model<IPersonInquiry>("PersonInquiry", personInquirySchema);
