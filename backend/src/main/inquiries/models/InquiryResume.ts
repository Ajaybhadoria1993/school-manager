import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { storedFileFields } from "../../storage/storedFiles";

/** The file of the resume a person who came left with the desk (PersonInquiry), kept apart so a list never reads it. One per person. */
export interface IInquiryResume {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  inquiryId: Types.ObjectId;
  /** The bytes, or null when they are in object storage under storageKey. */
  data: Buffer | null;
  storageKey: string | null;
  contentType: string;
  fileName: string;
}

const inquiryResumeSchema = new Schema<IInquiryResume>(
  {
    inquiryId: { type: Schema.Types.ObjectId, ref: "PersonInquiry", required: true },
    ...storedFileFields,
    contentType: { type: String, required: true },
    fileName: { type: String, required: true },
  },
  { timestamps: true }
);

inquiryResumeSchema.plugin(tenantScope);
inquiryResumeSchema.index({ tenantId: 1, inquiryId: 1 }, { unique: true, name: "one_resume_per_inquiry" });

export const InquiryResume = model<IInquiryResume>("InquiryResume", inquiryResumeSchema);
