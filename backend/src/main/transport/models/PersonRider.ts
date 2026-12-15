import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

export const PERSON_RIDER_KINDS = ["teacher", "staff"] as const;
export type PersonRiderKind = (typeof PERSON_RIDER_KINDS)[number];

/**
 * A teacher or a staff member who rides a school route (2026-12-15, owner: "staff aur teacher par bhi bus assign karo"; they follow the bus
 * of theirs on the map when they sign in). Like a student's `RouteRider` but with no boarding stop (the school only says which route), and one
 * bus per person. The person is the Teacher or the StaffMember record (`kind` says which). Year-free for the same reason as RouteRider.
 */
export interface IPersonRider {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  kind: PersonRiderKind;
  personId: Types.ObjectId;
  routeId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const personRiderSchema = new Schema<IPersonRider>(
  {
    kind: { type: String, enum: PERSON_RIDER_KINDS, required: true, immutable: true },
    personId: { type: Schema.Types.ObjectId, required: true, immutable: true },
    routeId: { type: Schema.Types.ObjectId, ref: "TransportRoute", required: true },
  },
  { timestamps: true }
);

personRiderSchema.plugin(tenantScope);
personRiderSchema.index({ tenantId: 1, kind: 1, personId: 1 }, { unique: true, name: "one_bus_per_person" });
personRiderSchema.index({ tenantId: 1, routeId: 1 });

export const PersonRider = model<IPersonRider>("PersonRider", personRiderSchema);
