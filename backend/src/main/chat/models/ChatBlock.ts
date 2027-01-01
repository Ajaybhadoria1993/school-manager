import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

/**
 * A chat somebody closed (docs/chat.md > Report and block): `by` takes no messages from `who`. With no `by` it is the school itself, which
 * stopped that person's chat after a report. Kept, like the messages, under the school's own record. Gone again with "Unblock".
 */
export interface IChatBlock {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  by: Types.ObjectId | null;
  who: Types.ObjectId;
  createdAt: Date;
}

const chatBlockSchema = new Schema<IChatBlock>(
  {
    by: { type: Schema.Types.ObjectId, ref: "User", default: null },
    who: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

chatBlockSchema.plugin(tenantScope);
chatBlockSchema.index({ tenantId: 1, by: 1, who: 1 }, { unique: true });
chatBlockSchema.index({ tenantId: 1, who: 1 });

export const ChatBlock = model<IChatBlock>("ChatBlock", chatBlockSchema);
