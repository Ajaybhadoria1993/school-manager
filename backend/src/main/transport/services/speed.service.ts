import { Types } from "mongoose";
import { instantAt, indiaNow } from "../../../utils/clock";
import { Notify } from "../../notifications/services/events";
import { StaffMember } from "../../staff/models/StaffMember";
import { DEFAULT_SPEED_LIMIT_KMPH, SPEED_ALERT_GAP_MINUTES, SPEED_LOG_MAX_SPELLS, SPEED_SPELL_GAP_SECONDS } from "../constants";
import { CrewMember } from "../models/CrewMember";
import { SpeedDay, type ISpeedDay } from "../models/SpeedDay";
import { TransportRoute } from "../models/TransportRoute";
import { Vehicle } from "../models/Vehicle";

/** Two readings further apart than this say nothing about each other. */
const SAME_DRIVE_SECONDS = 30;
/** Working speed out from two positions needs them this far apart in time, and a good GPS fix. */
const ESTIMATE_MIN_SECONDS = 4;
const ESTIMATE_MAX_SECONDS = 60;
const ESTIMATE_MAX_ACCURACY_M = 30;
/** A road vehicle of a school does not do this: a figure above it is a bad fix. */
const ESTIMATE_MAX_KMPH = 150;
/** A reading the phone itself thinks may be this far off is not held against the driver. */
const MAX_ACCURACY_M = 100;
/** Below this the vehicle is as good as standing: not worth a row. */
const MOVING_KMPH = 5;

/** What speed recording needs to know of a vehicle. */
export interface SpeedingVehicle {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  number: string;
  speedLimitKmph?: number | null;
  tripUserId?: Types.ObjectId | null;
}

export const limitOf = (vehicle: { speedLimitKmph?: number | null }): number => vehicle.speedLimitKmph ?? DEFAULT_SPEED_LIMIT_KMPH;

/** The day's figures as the map and the parent's screen need them. */
export const todayDto = (day: Pick<ISpeedDay, "topSpeedKmph" | "spells"> | null | undefined) => ({ topSpeedKmph: day?.topSpeedKmph ?? 0, overCount: day?.spells.length ?? 0 });
export type SpeedToday = ReturnType<typeof todayDto>;

/** What the last reading of this vehicle said, as far as speed goes. */
export interface LastReading {
  speedKmph: number | null;
  recordedAt: Date;
  /** When the vehicle was first seen at that point (a phone repeats its last fix while it waits for a new one). */
  movedAt?: Date | null;
  isLive: boolean;
}

/**
 * The speed of a reading that came without one (many phones give none): the distance from the last different point over the time since the
 * vehicle was first seen there. Null when that cannot be told honestly. `km` is the distance from the last point (0 when it is the same).
 */
export function estimateSpeed(last: LastReading | null, km: number, accuracy: number | null, now: Date): number | null {
  if (!last?.isLive) return null;
  const seconds = (now.getTime() - (last.movedAt ?? last.recordedAt).getTime()) / 1000;
  if (km === 0) return seconds < 15 ? last.speedKmph : 0;
  if (seconds < ESTIMATE_MIN_SECONDS || seconds > ESTIMATE_MAX_SECONDS) return null;
  if (accuracy == null || accuracy > ESTIMATE_MAX_ACCURACY_M) return null;
  if (km * 1000 <= accuracy) return 0; // moved less than the GPS may be off: standing
  const kmph = Math.round((km / (seconds / 3600)) * 10) / 10;
  return kmph > ESTIMATE_MAX_KMPH ? null : kmph;
}

/**
 * The speed that is counted: one the vehicle HELD over two different points, so a single wrong fix never records a driver as speeding.
 * Null when there is nothing to confirm it with.
 */
export function heldSpeed(last: LastReading | null, speed: number | null, moved: boolean, accuracy: number | null, now: Date): number | null {
  if (!last?.isLive || !moved || speed == null || last.speedKmph == null) return null;
  if (now.getTime() - last.recordedAt.getTime() > SAME_DRIVE_SECONDS * 1000) return null;
  if (accuracy != null && accuracy > MAX_ACCURACY_M) return null;
  return Math.min(speed, last.speedKmph);
}

export class SpeedService {
  /**
   * Adds a counted speed to today's row: the day's top speed, and, over the limit, a spell (or the running one carried on) and a word to
   * the school. Returns the day as it now stands. Pings of one vehicle come one after another, so reading the row and writing it back is safe enough.
   */
  static async record(vehicle: SpeedingVehicle, speed: number | null, at: { lat: number; lng: number }, now: Date): Promise<SpeedToday> {
    const filter = { tenantId: vehicle.tenantId, vehicleId: vehicle._id, date: indiaNow().date };
    const day = await SpeedDay.findOne(filter).lean();
    if (speed == null || speed < MOVING_KMPH) return todayDto(day);

    const limit = limitOf(vehicle);
    const top = Math.max(day?.topSpeedKmph ?? 0, speed);
    const spells = [...(day?.spells ?? [])];
    let limitKmph = day?.limitKmph ?? null;
    if (speed > limit) {
      limitKmph = limit;
      const running = spells[spells.length - 1];
      if (running && now.getTime() - running.to.getTime() <= SPEED_SPELL_GAP_SECONDS * 1000) {
        spells[spells.length - 1] = speed > running.topSpeedKmph ? { ...running, to: now, topSpeedKmph: speed, lat: at.lat, lng: at.lng } : { ...running, to: now };
      } else if (spells.length < SPEED_LOG_MAX_SPELLS) {
        spells.push({ from: now, to: now, topSpeedKmph: speed, lat: at.lat, lng: at.lng });
      }
    }
    await SpeedDay.updateOne(filter, { $set: { topSpeedKmph: top, limitKmph, spells }, $setOnInsert: { createdAt: now } }, { upsert: true });
    if (speed > limit) await SpeedService.alert(vehicle, filter, speed, limit, now);
    return todayDto({ topSpeedKmph: top, spells });
  }

  /** Tells the people who run the school, unless they were told of this vehicle within the last SPEED_ALERT_GAP_MINUTES. */
  private static async alert(vehicle: SpeedingVehicle, day: { tenantId: Types.ObjectId; vehicleId: Types.ObjectId; date: string }, speed: number, limit: number, now: Date) {
    const quietSince = new Date(now.getTime() - SPEED_ALERT_GAP_MINUTES * 60_000);
    // One write both asks and takes the turn, so two readings at once cannot both ring.
    const turn = await SpeedDay.updateOne({ ...day, $or: [{ alertedAt: null }, { alertedAt: { $lte: quietSince } }] }, { $set: { alertedAt: now } });
    if (turn.modifiedCount === 0) return;
    Notify.vehicleSpeeding(vehicle.tenantId.toString(), async () => ({ number: vehicle.number, speedKmph: Math.round(speed), limitKmph: limit, drivers: await SpeedService.driversOf(vehicle) }));
  }

  /** Who is driving: whoever's trip is running from the app, else the drivers of its routes. */
  private static async driversOf(vehicle: SpeedingVehicle): Promise<string[]> {
    if (vehicle.tripUserId) {
      const member = await StaffMember.findOne({ tenantId: vehicle.tenantId, userId: vehicle.tripUserId }).select("name").lean();
      if (member) return [member.name];
    }
    const routes = await TransportRoute.find({ tenantId: vehicle.tenantId, vehicleId: vehicle._id, isActive: true }).select("driverId").lean();
    const drivers = await CrewMember.find({ tenantId: vehicle.tenantId, _id: { $in: routes.flatMap((r) => (r.driverId ? [r.driverId] : [])) } }).select("name").lean();
    return drivers.map((d) => d.name);
  }

  /** Today's figures of every vehicle of the school, by vehicle id. */
  static async today(school: Types.ObjectId) {
    const rows = await SpeedDay.find({ tenantId: school, date: indiaNow().date }).lean();
    return new Map(rows.map((r) => [r.vehicleId.toString(), todayDto(r)]));
  }

  /** Every day of the last `days` on which a vehicle went over its limit, newest first. */
  static async speeding(tenantId: string, days: number) {
    const school = new Types.ObjectId(tenantId);
    const today = indiaNow().date;
    const since = new Date(instantAt(today, 12 * 60).getTime() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
    const rows = await SpeedDay.find({ tenantId: school, date: { $gte: since }, "spells.0": { $exists: true } }).sort({ date: -1 }).lean();
    const vehicles = await Vehicle.find({ tenantId: school, _id: { $in: rows.map((r) => r.vehicleId) } }).select("number registrationNumber").lean();
    const byId = new Map(vehicles.map((v) => [v._id.toString(), v]));
    return {
      days,
      items: rows.flatMap((r) => {
        const v = byId.get(r.vehicleId.toString());
        if (!v) return []; // the vehicle was deleted since
        return [
          {
            vehicleId: r.vehicleId.toString(),
            number: v.number,
            registrationNumber: v.registrationNumber,
            date: r.date,
            limitKmph: r.limitKmph ?? DEFAULT_SPEED_LIMIT_KMPH,
            topSpeedKmph: r.topSpeedKmph,
            spells: [...r.spells].reverse().map((s) => ({ from: s.from.toISOString(), to: s.to.toISOString(), topSpeedKmph: s.topSpeedKmph, lat: s.lat, lng: s.lng })),
          },
        ];
      }),
    };
  }
}
