import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

/**
 * Who answers change requests, besides the school admin (who always does): the principal, when the admin allows it on the Permissions page.
 * One record per school, kept on its first side (every medium follows it), as the permission lists are.
 */
export interface IRequestSetting {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  principalMayDecide: boolean;
  updatedBy: Types.ObjectId | null;
}

const requestSettingSchema = new Schema<IRequestSetting>(
  {
    principalMayDecide: { type: Boolean, default: false },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

requestSettingSchema.plugin(tenantScope);
requestSettingSchema.index({ tenantId: 1 }, { unique: true, name: "one_request_setting_per_school" });

export const RequestSetting = model<IRequestSetting>("RequestSetting", requestSettingSchema);
