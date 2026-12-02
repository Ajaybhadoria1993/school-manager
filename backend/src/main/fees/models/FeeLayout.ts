import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { MAX_SECTION_NAME, SECTION_KINDS, type FeeSection } from "../constants";

/**
 * The school's own sections of the fee structure page (their names, order and how what is in them is paid): the same for every class. One
 * record for each school that changed them; it is the school's way of writing its fees, not one session's record.
 */
export interface IFeeLayout {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  sections: FeeSection[];
  createdAt: Date;
  updatedAt: Date;
}

const sectionSchema = new Schema<FeeSection>(
  {
    id: { type: String, required: true, maxlength: 40 },
    name: { type: String, required: true, trim: true, maxlength: MAX_SECTION_NAME },
    kind: { type: String, enum: SECTION_KINDS, required: true },
  },
  // `id` is the school's own field here, not Mongoose's virtual.
  { _id: false, id: false }
);

const layoutSchema = new Schema<IFeeLayout>({ sections: { type: [sectionSchema], required: true } }, { timestamps: true });

layoutSchema.plugin(tenantScope);
layoutSchema.index({ tenantId: 1 }, { unique: true, name: "one_fee_layout_per_school" });

export const FeeLayout = model<IFeeLayout>("FeeLayout", layoutSchema);
