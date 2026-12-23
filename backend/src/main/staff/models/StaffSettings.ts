import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { CUSTOM_FIELD_TYPES, CUSTOM_KEY, FIELD_MODES, MAX_CUSTOM_LABEL, MAX_CUSTOM_OPTION, type CustomFieldDef, type FieldMode } from "../../students/constants";
import { STAFF_DETAIL_KEYS, type StaffDetailKey } from "../constants";

/**
 * How one school keeps its staff's details (Staff > Manage fields, 2026-12-21, the way Teacher > Manage fields works): which usual details
 * Add staff needs, may leave empty or does not ask (`fields`; one not listed is optional) and its own fields (a PAN number, a blood
 * group...); a person's answers are kept in `StaffMember.custom` by the field's `c_` key. There is no Excel of staff. One per school.
 */
export interface IStaffSettings {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  fields: { key: StaffDetailKey; mode: FieldMode }[];
  customFields: CustomFieldDef[];
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const staffSettingsSchema = new Schema<IStaffSettings>(
  {
    fields: {
      type: [
        new Schema(
          {
            key: { type: String, enum: STAFF_DETAIL_KEYS, required: true },
            mode: { type: String, enum: FIELD_MODES, required: true },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    customFields: {
      type: [
        new Schema(
          {
            key: { type: String, match: CUSTOM_KEY, required: true },
            label: { type: String, required: true, trim: true, maxlength: MAX_CUSTOM_LABEL },
            type: { type: String, enum: CUSTOM_FIELD_TYPES, required: true },
            options: { type: [{ type: String, trim: true, maxlength: MAX_CUSTOM_OPTION }], default: [] },
            mode: { type: String, enum: FIELD_MODES, required: true },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

staffSettingsSchema.plugin(tenantScope);
staffSettingsSchema.index({ tenantId: 1 }, { unique: true, name: "one_staff_settings_per_school" });

export const StaffSettings = model<IStaffSettings>("StaffSettings", staffSettingsSchema);
