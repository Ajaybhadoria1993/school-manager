import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { MAX_NAME, MAX_NOTES, VEHICLE_TYPES, type VehicleType } from "../constants";

/**
 * One vehicle of the school. `number` is the school's own name for it ("Bus 1", "Van 3"); `registrationNumber` is the one on its plate
 * ("MP09 AB 1234"). The last day of each paper is a calendar day, "2027-03-31" (or null: not given). Never deleted once it is on a route:
 * it is made inactive.
 */
export interface IVehicle {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  number: string;
  /** Lower-cased, single-spaced: "bus 1" and "Bus  1" are the same vehicle. */
  numberKey: string;
  registrationNumber: string;
  /** The plate without spaces and dashes, upper case: how two spellings of it are told to be the same. */
  registrationKey: string;
  type: VehicleType;
  seats: number;
  /** "Tata Starbus", "Force Traveller". */
  model: string | null;
  insuranceExpiry: string | null;
  fitnessExpiry: string | null;
  pollutionExpiry: string | null;
  permitExpiry: string | null;
  notes: string | null;
  isActive: boolean;
  /**
   * Its own driver (a working CrewMember, role driver), or null. One driver is on one vehicle at a time (a unique index); a vehicle made
   * inactive, or a driver made inactive, lets go of the other.
   */
  driverId: Types.ObjectId | null;
  /** The speed it should not go over (km/h); null for the usual school-bus limit (DEFAULT_SPEED_LIMIT_KMPH). */
  speedLimitKmph: number | null;
  /** SHA-256 of the secret in the driver's tracking link (never the secret itself); null when no link is issued. Not read unless asked for. */
  trackingKeyHash: string | null;
  /** When the current driver link was made; null when none is in force. */
  trackingKeyAt: Date | null;
  /** The trip a driver started in the staff app (services/trip.service.ts): the hash of its key, when it began and whose it is. */
  tripKeyHash: string | null;
  tripKeyAt: Date | null;
  tripUserId: Types.ObjectId | null;
  /** Set while the running trip is paused (a puncture): since when, and why. */
  tripPausedAt: Date | null;
  tripPauseReason: string | null;
  /** When a driver last started a trip in the app; set, the vehicle stays on the live map between trips. */
  appTrackedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const vehicleSchema = new Schema<IVehicle>(
  {
    number: { type: String, required: true, trim: true, maxlength: MAX_NAME },
    numberKey: { type: String, required: true },
    registrationNumber: { type: String, required: true, trim: true, uppercase: true, maxlength: 20 },
    registrationKey: { type: String, required: true },
    type: { type: String, enum: VEHICLE_TYPES, required: true, default: "bus" },
    seats: { type: Number, required: true, min: 1 },
    model: { type: String, default: null, trim: true, maxlength: MAX_NAME },
    insuranceExpiry: { type: String, default: null },
    fitnessExpiry: { type: String, default: null },
    pollutionExpiry: { type: String, default: null },
    permitExpiry: { type: String, default: null },
    notes: { type: String, default: null, trim: true, maxlength: MAX_NOTES },
    isActive: { type: Boolean, default: true },
    driverId: { type: Schema.Types.ObjectId, ref: "CrewMember", default: null },
    speedLimitKmph: { type: Number, default: null },
    trackingKeyHash: { type: String, default: null, select: false },
    trackingKeyAt: { type: Date, default: null },
    tripKeyHash: { type: String, default: null, select: false },
    tripKeyAt: { type: Date, default: null },
    tripUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    tripPausedAt: { type: Date, default: null },
    tripPauseReason: { type: String, default: null, maxlength: 200 },
    appTrackedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

vehicleSchema.plugin(tenantScope);
vehicleSchema.index({ tenantId: 1, numberKey: 1 }, { unique: true, name: "one_vehicle_per_number" });
vehicleSchema.index({ tenantId: 1, registrationKey: 1 }, { unique: true, name: "one_vehicle_per_plate" });
// One driver on one vehicle at a time (only vehicles that have a driver count).
vehicleSchema.index({ tenantId: 1, driverId: 1 }, { unique: true, partialFilterExpression: { driverId: { $type: "objectId" } }, name: "one_vehicle_per_driver" });

export const Vehicle = model<IVehicle>("Vehicle", vehicleSchema);
