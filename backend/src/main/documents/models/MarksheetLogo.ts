import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { storedFileFields } from "../../storage/storedFiles";

/** The second logo of a school's marksheets (its board's), one per school. Checked by its first bytes, like the school's own logo. */
export interface IMarksheetLogo {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  /** The bytes, or null when they are in object storage under storageKey. */
  data: Buffer | null;
  storageKey: string | null;
  contentType: string;
  createdAt: Date;
  updatedAt: Date;
}

const marksheetLogoSchema = new Schema<IMarksheetLogo>({ ...storedFileFields, contentType: { type: String, required: true } }, { timestamps: true });

marksheetLogoSchema.plugin(tenantScope);
marksheetLogoSchema.index({ tenantId: 1 }, { unique: true, name: "one_marksheet_logo_per_school" });

export const MarksheetLogo = model<IMarksheetLogo>("MarksheetLogo", marksheetLogoSchema);
