import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { DESIGNATIONS } from "../../tenants/constants";

export const ROLE_CHANGE_STATUSES = ["pending", "approved", "rejected", "cancelled"] as const;
export type RoleChangeStatus = (typeof ROLE_CHANGE_STATUSES)[number];
export const MAX_ROLE_REASON = 300;

/**
 * The main admin's request to change their own post (2026-12-20): answered by the platform team, not by the school. Year-free: a person's
 * post is not of one session.
 */
export interface IRoleChangeRequest {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  /** The post they had when they asked ("" for an older school whose admin had none of the five). */
  from: string;
  to: string;
  reason: string;
  status: RoleChangeStatus;
  /** Why it was rejected, for the admin to read. */
  note: string | null;
  decidedBy: Types.ObjectId | null;
  decidedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const roleChangeSchema = new Schema<IRoleChangeRequest>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    from: { type: String, default: "", maxlength: 50 },
    to: { type: String, enum: DESIGNATIONS, required: true },
    reason: { type: String, required: true, trim: true, maxlength: MAX_ROLE_REASON },
    status: { type: String, enum: ROLE_CHANGE_STATUSES, default: "pending" },
    note: { type: String, default: null, maxlength: MAX_ROLE_REASON },
    decidedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    decidedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

roleChangeSchema.plugin(tenantScope);
// One request waits at a time.
roleChangeSchema.index({ tenantId: 1, userId: 1 }, { unique: true, partialFilterExpression: { status: "pending" }, name: "one_pending_role_change" });
roleChangeSchema.index({ status: 1, createdAt: -1 });

export const RoleChangeRequest = model<IRoleChangeRequest>("RoleChangeRequest", roleChangeSchema);
