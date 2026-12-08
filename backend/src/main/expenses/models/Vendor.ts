import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

/** Someone the school buys from or pays for work (a stationer, an electrician). Never deleted: made inactive, and active again. */
export interface IVendor {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  name: string;
  /** Lower-cased name: two vendors of one school cannot share a name. */
  nameKey: string;
  mobile: string | null;
  address: string | null;
  gstin: string | null;
  note: string | null;
  active: boolean;
  createdBy: { userId: Types.ObjectId; name: string };
  createdAt: Date;
  updatedAt: Date;
}

const personSchema = new Schema({ userId: { type: Schema.Types.ObjectId, required: true }, name: { type: String, required: true } }, { _id: false });

const vendorSchema = new Schema<IVendor>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    nameKey: { type: String, required: true },
    mobile: { type: String, default: null },
    address: { type: String, trim: true, maxlength: 200, default: null },
    gstin: { type: String, trim: true, uppercase: true, maxlength: 15, default: null },
    note: { type: String, trim: true, maxlength: 300, default: null },
    active: { type: Boolean, default: true },
    createdBy: { type: personSchema, required: true },
  },
  { timestamps: true }
);
vendorSchema.plugin(tenantScope);
vendorSchema.index({ tenantId: 1, nameKey: 1 }, { unique: true });

export const Vendor = model<IVendor>("Vendor", vendorSchema);
