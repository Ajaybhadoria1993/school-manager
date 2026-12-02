import { Schema, model, Types } from "mongoose";

/**
 * The code a parent signs in to the parent app with, one record for a mobile number (main/parents/services/parentAuth.service.ts). It is not
 * one school's: the same number may be a parent's in several schools. Only hashes are kept.
 */
export interface IParentOtp {
  _id: Types.ObjectId;
  /** 10 digits, no +91. */
  mobile: string;
  /** The code that works now; null once it was used (or could not be sent). */
  codeHash: string | null;
  /** The code was right and the number has several schools: the token that picks one. */
  selectionHash: string | null;
  /** When the code, or the choice of a school, stops working. */
  expiresAt: Date;
  /** How often this code was typed. */
  attempts: number;
  /** Codes sent since `windowStartedAt` (the limit on asking). */
  sends: number;
  windowStartedAt: Date;
  /** When the last code was sent (the wait before the next). */
  sentAt: Date;
  /** The record is removed after this: nothing in it matters then. */
  purgeAt: Date;
}

const parentOtpSchema = new Schema<IParentOtp>(
  {
    mobile: { type: String, required: true, match: /^[6-9]\d{9}$/ },
    codeHash: { type: String, default: null },
    selectionHash: { type: String, default: null },
    expiresAt: { type: Date, required: true },
    attempts: { type: Number, default: 0 },
    sends: { type: Number, required: true },
    windowStartedAt: { type: Date, required: true },
    sentAt: { type: Date, required: true },
    purgeAt: { type: Date, required: true },
  },
  { timestamps: true }
);

parentOtpSchema.index({ mobile: 1 }, { unique: true, name: "one_otp_per_mobile" });
parentOtpSchema.index({ selectionHash: 1 }, { partialFilterExpression: { selectionHash: { $type: "string" } } });
// MongoDB removes it by itself.
parentOtpSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 });

export const ParentOtp = model<IParentOtp>("ParentOtp", parentOtpSchema);
