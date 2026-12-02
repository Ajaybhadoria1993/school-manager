import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

/**
 * A parent or guardian, as ONE record however many children they have at the school: students link to it (Student.guardians), so
 * a mother of three is one guardian with three children, and the parent app can show all of them.
 *
 * The mobile number is how the parent signs in to the parent app (mobile + WhatsApp code, ParentAuthService), so it is kept as its 10
 * digits and is unique in the school: the database refuses a second guardian with the same mobile, and an admission LINKS the existing
 * guardian instead of copying it. `mobileVerifiedAt` stays null until a code proves the number.
 * `userId` is the parent's account: a User with the role "parent", which the parent API and the notifications go by, made at the first
 * sign-in in the app (accounts from before 2026-12-01, with a username, are used again). It has no password anybody knows.
 * Year-free on purpose: a parent is the same person every session (see YEAR_FREE_MODELS).
 */
export interface IGuardian {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  name: string;
  /** 10 digits, no +91. null only for a second guardian whose number was not given. */
  mobile: string | null;
  mobileVerifiedAt: Date | null;
  alternateMobile: string | null;
  email: string | null;
  occupation: string | null;
  /** The parent's account (null: none). */
  userId: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const guardianSchema = new Schema<IGuardian>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    mobile: { type: String, default: null, match: /^[6-9]\d{9}$/ },
    mobileVerifiedAt: { type: Date, default: null },
    alternateMobile: { type: String, default: null, match: /^[6-9]\d{9}$/ },
    email: { type: String, default: null, lowercase: true, trim: true, maxlength: 254 },
    occupation: { type: String, default: null, trim: true, maxlength: 60 },
    userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

// Adds `tenantId` and refuses any query that does not filter by it (see tenantScope.ts).
guardianSchema.plugin(tenantScope);
// One guardian per mobile number in a school; guardians without a number are not compared with each other.
guardianSchema.index(
  { tenantId: 1, mobile: 1 },
  { unique: true, partialFilterExpression: { mobile: { $type: "string" } }, name: "one_guardian_per_mobile" }
);

// The parent app finds a typed number in every school (ParentAccess).
guardianSchema.index({ mobile: 1 }, { name: "guardian_by_mobile" });

// A signed-in parent is found by their account; an account belongs to one guardian.
guardianSchema.index({ tenantId: 1, userId: 1 }, { unique: true, partialFilterExpression: { userId: { $type: "objectId" } }, name: "one_guardian_per_login" });

export const Guardian = model<IGuardian>("Guardian", guardianSchema);
