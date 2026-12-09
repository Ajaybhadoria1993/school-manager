import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { CHANGE_KINDS, MAX_NOTE, MAX_REASON, REQUEST_STATUSES, type ChangeKind, type RequestStatus } from "../constants";

/**
 * A request to change something that is locked once given (docs/requests.md): a file uploaded wrongly, a child's marks entered wrongly. The
 * person asks with a reason; the school admin (or the principal, if allowed) accepts or declines. An accepted request allows ONE change of that
 * one thing, and is `used` by it. Year-free: a request is about a record, and the records it names say their own year.
 */
export interface IChangeRequest {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  kind: ChangeKind;
  targetId: Types.ObjectId;
  part: string;
  /** What it is about, in words, made by the server when asked ("Aadhaar card (back side) of Rahul Sharma, Class 5"). */
  title: string;
  /** More of it: a class, a date, the marks entered. */
  detail: string | null;
  reason: string;
  status: RequestStatus;
  requestedBy: { userId: Types.ObjectId; name: string; role: string };
  decidedBy: { userId: Types.ObjectId; name: string } | null;
  decidedAt: Date | null;
  note: string | null;
  usedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const person = { userId: { type: Schema.Types.ObjectId, ref: "User", required: true }, name: { type: String, required: true } };

const changeRequestSchema = new Schema<IChangeRequest>(
  {
    kind: { type: String, enum: CHANGE_KINDS, required: true },
    targetId: { type: Schema.Types.ObjectId, required: true },
    part: { type: String, required: true, maxlength: 80 },
    title: { type: String, required: true, maxlength: 300 },
    detail: { type: String, default: null, maxlength: 300 },
    reason: { type: String, required: true, trim: true, maxlength: MAX_REASON },
    status: { type: String, enum: REQUEST_STATUSES, default: "pending" },
    requestedBy: { type: new Schema({ ...person, role: { type: String, required: true } }, { _id: false }), required: true },
    decidedBy: { type: new Schema(person, { _id: false }), default: null },
    decidedAt: { type: Date, default: null },
    note: { type: String, default: null, maxlength: MAX_NOTE },
    usedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

changeRequestSchema.plugin(tenantScope);
// The admin's list, newest first; and "is there an open request for this one thing".
changeRequestSchema.index({ tenantId: 1, status: 1, createdAt: -1 });
changeRequestSchema.index({ tenantId: 1, kind: 1, targetId: 1, part: 1, status: 1 });
changeRequestSchema.index({ tenantId: 1, "requestedBy.userId": 1, createdAt: -1 });

export const ChangeRequest = model<IChangeRequest>("ChangeRequest", changeRequestSchema);
