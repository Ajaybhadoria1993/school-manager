import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { REPORT_NOTE_MAX, REPORT_REASONS, type ReportReason } from "../constants";

/**
 * Somebody told the school about a chat message, or about the person who writes to them (docs/chat.md > Report and block). Only the admin and
 * the principal see it, and never the one it is about. The message itself stays where it is: this only points at it.
 */
export interface IChatReport {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  /** Who reported, and whom. */
  by: Types.ObjectId;
  who: Types.ObjectId;
  /** The message; null for a report about the person. */
  messageId: Types.ObjectId | null;
  reason: ReportReason;
  note: string | null;
  createdAt: Date;
  /** When the school dealt with it, and who did; null while it waits. */
  doneAt: Date | null;
  doneBy: Types.ObjectId | null;
}

const chatReportSchema = new Schema<IChatReport>(
  {
    by: { type: Schema.Types.ObjectId, ref: "User", required: true },
    who: { type: Schema.Types.ObjectId, ref: "User", required: true },
    messageId: { type: Schema.Types.ObjectId, ref: "ChatMessage", default: null },
    reason: { type: String, enum: Object.keys(REPORT_REASONS), required: true },
    note: { type: String, default: null, maxlength: REPORT_NOTE_MAX },
    doneAt: { type: Date, default: null },
    doneBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

chatReportSchema.plugin(tenantScope);
// One report at a time of the same thing by the same person: a second one only changes its words.
chatReportSchema.index({ tenantId: 1, by: 1, who: 1, messageId: 1 }, { unique: true, partialFilterExpression: { doneAt: null } });
chatReportSchema.index({ tenantId: 1, doneAt: 1, _id: -1 });

export const ChatReport = model<IChatReport>("ChatReport", chatReportSchema);
