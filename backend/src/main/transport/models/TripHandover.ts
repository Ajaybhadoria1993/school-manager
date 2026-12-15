import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { TRIP_HANDOVER_KEEP_DAYS } from "../constants";

/**
 * One driver's ride of a vehicle, passed to another driver for ONE day (India). `ownerCrewId` is the driver the route names; `toCrewId` is
 * who drives it that day; `fromCrewId` is who passed it last (the owner, or a driver it was already passed to). The route itself is not
 * changed, so the next day it is the owner's again.
 */
export interface ITripHandover {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  vehicleId: Types.ObjectId;
  /** "2026-12-14", India. */
  date: string;
  ownerCrewId: Types.ObjectId;
  fromCrewId: Types.ObjectId;
  toCrewId: Types.ObjectId;
  /** Why (the school or the driver may say nothing: empty). */
  reason: string;
  createdAt: Date;
}

const handoverSchema = new Schema<ITripHandover>({
  vehicleId: { type: Schema.Types.ObjectId, ref: "Vehicle", required: true },
  date: { type: String, required: true },
  ownerCrewId: { type: Schema.Types.ObjectId, ref: "CrewMember", required: true },
  fromCrewId: { type: Schema.Types.ObjectId, ref: "CrewMember", required: true },
  toCrewId: { type: Schema.Types.ObjectId, ref: "CrewMember", required: true },
  reason: { type: String, default: "", maxlength: 200 },
  createdAt: { type: Date, default: Date.now },
});

handoverSchema.plugin(tenantScope);
handoverSchema.index({ tenantId: 1, date: 1, vehicleId: 1, ownerCrewId: 1 }, { unique: true, name: "one_handover_of_a_ride_per_day" });
handoverSchema.index({ createdAt: 1 }, { expireAfterSeconds: TRIP_HANDOVER_KEEP_DAYS * 86_400, name: "forget_old_handovers" });

export const TripHandover = model<ITripHandover>("TripHandover", handoverSchema);
