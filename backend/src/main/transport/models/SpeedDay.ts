import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { SPEED_LOG_KEEP_DAYS } from "../constants";

/** One stretch of driving faster than the vehicle's limit: when it began and was last seen, its highest speed and where that was. */
export interface ISpeedSpell {
  from: Date;
  to: Date;
  topSpeedKmph: number;
  lat: number;
  lng: number;
}

/**
 * How fast a vehicle went on one day (India): ONE row per vehicle per day. The trail of positions is not kept; only the day's top speed
 * and the stretches over the limit, so the office can see rash driving it did not watch happen.
 */
export interface ISpeedDay {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  vehicleId: Types.ObjectId;
  /** "2026-12-14", India. */
  date: string;
  /** The limit in force the last time the vehicle went over it (km/h); null on a day it never did. */
  limitKmph: number | null;
  topSpeedKmph: number;
  spells: ISpeedSpell[];
  /** When the school was last told of this vehicle going too fast today. */
  alertedAt: Date | null;
  /** When the row was first made (MongoDB drops it SPEED_LOG_KEEP_DAYS later). */
  createdAt: Date;
}

const spellSchema = new Schema<ISpeedSpell>(
  {
    from: { type: Date, required: true },
    to: { type: Date, required: true },
    topSpeedKmph: { type: Number, required: true },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
  },
  { _id: false }
);

const speedDaySchema = new Schema<ISpeedDay>({
  vehicleId: { type: Schema.Types.ObjectId, ref: "Vehicle", required: true },
  date: { type: String, required: true },
  limitKmph: { type: Number, default: null },
  topSpeedKmph: { type: Number, default: 0 },
  spells: { type: [spellSchema], default: [] },
  alertedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
});

speedDaySchema.plugin(tenantScope);
speedDaySchema.index({ tenantId: 1, vehicleId: 1, date: 1 }, { unique: true, name: "one_speed_day_per_vehicle" });
speedDaySchema.index({ createdAt: 1 }, { expireAfterSeconds: SPEED_LOG_KEEP_DAYS * 86_400, name: "forget_old_speed_days" });

export const SpeedDay = model<ISpeedDay>("SpeedDay", speedDaySchema);
