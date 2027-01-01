import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { CHAT_TEXT_MAX } from "../constants";

/**
 * One message between two people of a school (docs/chat.md). `tenantId` is the school's own record (the first medium), so people of all its
 * mediums and branches share one chat. `pair` is the two ids in order: a conversation is every message of one pair, so there is no second
 * record to keep in step.
 */
export interface IChatMessage {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  pair: string;
  fromId: Types.ObjectId;
  toId: Types.ObjectId;
  text: string;
  /** When the one it was written to opened the conversation. */
  readAt: Date | null;
  /** When the one it was written to took it off their own screen. Missing on messages from before 2027-01-01. */
  hiddenAt?: Date | null;
  /** When the school took it away after a report: neither of the two reads it any more. */
  removedAt?: Date | null;
  createdAt: Date;
}

const chatMessageSchema = new Schema<IChatMessage>(
  {
    pair: { type: String, required: true },
    fromId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    toId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    text: { type: String, required: true, maxlength: CHAT_TEXT_MAX },
    readAt: { type: Date, default: null },
    hiddenAt: { type: Date, default: null },
    removedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

chatMessageSchema.plugin(tenantScope);
// A conversation, newest first (by _id, which grows with time).
chatMessageSchema.index({ tenantId: 1, pair: 1, _id: -1 });
// One's conversations, and what is unread.
chatMessageSchema.index({ tenantId: 1, toId: 1, readAt: 1 });
chatMessageSchema.index({ tenantId: 1, fromId: 1 });

export const ChatMessage = model<IChatMessage>("ChatMessage", chatMessageSchema);
