import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

/**
 * One "Scan from phone" code: the person who asked for it, and (once the phone has sent it) the one file waiting to be collected. It is
 * not a record of the school: MongoDB removes it when it expires.
 */
export interface IPhoneUpload {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  /** SHA-256 of the link in the QR code: the code itself is never stored. */
  linkHash: string;
  status: "waiting" | "uploaded";
  fileName?: string;
  contentType?: string;
  size?: number;
  data?: Buffer;
  expiresAt: Date;
}

const phoneUploadSchema = new Schema<IPhoneUpload>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    linkHash: { type: String, required: true },
    status: { type: String, enum: ["waiting", "uploaded"], default: "waiting" },
    fileName: { type: String, maxlength: 140 },
    contentType: String,
    size: Number,
    data: Buffer,
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);
phoneUploadSchema.plugin(tenantScope);
phoneUploadSchema.index({ linkHash: 1 }, { unique: true });
phoneUploadSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const PhoneUpload = model<IPhoneUpload>("PhoneUpload", phoneUploadSchema);
