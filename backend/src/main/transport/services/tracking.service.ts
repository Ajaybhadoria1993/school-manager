import { kmBetween } from "../../../utils/geo";
import { FEATURE_OFF, disabledFeaturesOf } from "../../features/services/featureAccess.service";
import { driversOfVehicles } from "./vehicleDriver";
import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { Types } from "mongoose";
import { env } from "../../../config/env";
import { ApiError } from "../../../utils/ApiError";
import { pushToTracking } from "../../../realtime/socket";
import { Tenant } from "../../tenants/models/Tenant";
import { StaffMember } from "../../staff/models/StaffMember";
import { User } from "../../users/models/User";
import { clock } from "../../../utils/clock";
import { ALL_TENANTS } from "../../tenants/plugins/tenantScope";
import { LIVE_WITHIN_SECONDS, TRIP_MAX_HOURS } from "../constants";
import { CrewMember } from "../models/CrewMember";
import { TransportRoute } from "../models/TransportRoute";
import { Vehicle } from "../models/Vehicle";
import { VehiclePosition, type IVehiclePosition } from "../models/VehiclePosition";
import type { PingInput } from "../schemas/transport.schemas";
import { estimateSpeed, heldSpeed, limitOf, SpeedService, todayDto } from "./speed.service";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(id.toString());
const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
const OBJECT_ID = /^[a-f\d]{24}$/i;
const KEY_INVALID = () => ApiError.unauthorized("This tracking link is not valid any more. Ask the school for a new one.", "TRACKING_KEY_INVALID");

/** The most a road vehicle can average between two readings, and the distance below which no reading is doubted (GPS noise). */
const MAX_SPEED_KMPH = 300;
const MIN_JUMP_KM = 5;

export type PositionStatus = "live" | "offline";

/** A trip started longer ago than this has ended by itself: the driver forgot to press End trip. */
export const tripStillRunning = (startedAt: Date | null | undefined, now = clock.now()) => !!startedAt && now.getTime() - startedAt.getTime() < TRIP_MAX_HOURS * 3_600_000;

/** Why and since when a running trip is paused, or null. */
const pausedOf = (v: { tripKeyAt?: Date | null; tripPausedAt?: Date | null; tripPauseReason?: string | null }) =>
  v.tripPausedAt && tripStillRunning(v.tripKeyAt) ? { since: v.tripPausedAt.toISOString(), reason: v.tripPauseReason ?? "" } : null;

/** A vehicle's last position as the map needs it. "live" while it reported within LIVE_WITHIN_SECONDS of a trip that has not ended. */
export function positionDto(p: Pick<IVehiclePosition, "lat" | "lng" | "speedKmph" | "heading" | "accuracy" | "recordedAt" | "isLive">, now = clock.now()) {
  const ageSeconds = Math.max(0, Math.round((now.getTime() - p.recordedAt.getTime()) / 1000));
  const status: PositionStatus = p.isLive && ageSeconds <= LIVE_WITHIN_SECONDS ? "live" : "offline";
  return { lat: p.lat, lng: p.lng, speedKmph: p.speedKmph, heading: p.heading, accuracy: p.accuracy, recordedAt: p.recordedAt.toISOString(), ageSeconds, status };
}

/**
 * Live tracking: the driver's phone sends its position (`ping`), the office reads every vehicle's last one (`live`) and gets each new one on the
 * socket. The driver has no login: each vehicle has a private link, `<vehicleId>.<secret>`; only the secret's SHA-256 is kept, and a new link
 * replaces the old one.
 */
export class TrackingService {
  // ---- the driver's link --------------------------------------------------------------------------------------------------------------
  /** Makes (or replaces) the vehicle's driver link. The secret is shown this once: the school keeps only its hash. */
  static async issueKey(tenantId: string, vehicleId: string) {
    const school = asId(tenantId);
    const secret = randomBytes(24).toString("base64url");
    const done = await Vehicle.updateOne({ _id: vehicleId, tenantId: school }, { $set: { trackingKeyHash: sha256(secret), trackingKeyAt: new Date() } });
    if (done.matchedCount === 0) throw ApiError.notFound("Vehicle not found", "VEHICLE_NOT_FOUND");
    return { key: `${vehicleId}.${secret}` };
  }

  /** Switches the link off (a lost phone, a driver who left): pings with it are refused from now on. */
  static async revokeKey(tenantId: string, vehicleId: string) {
    const school = asId(tenantId);
    // A trip running from the app ends with it: "switch off" means this vehicle is no longer heard.
    const done = await Vehicle.updateOne({ _id: vehicleId, tenantId: school }, { $set: { trackingKeyHash: null, trackingKeyAt: null, tripKeyHash: null, tripKeyAt: null, tripUserId: null, tripPausedAt: null, tripPauseReason: null } });
    if (done.matchedCount === 0) throw ApiError.notFound("Vehicle not found", "VEHICLE_NOT_FOUND");
    await TrackingService.goOffline(school, asId(vehicleId));
  }

  /**
   * Which vehicle a key is for: the driver's web link, or the trip a driver started in the app. This is the one place that looks a vehicle
   * up before knowing its school (the phone knows only the key), so it opts out of the school filter on purpose and takes the school from
   * the vehicle it finds. Every failure gives the same answer.
   */
  static async vehicleFromKey(token: string | null | undefined) {
    const [id, secret, ...extra] = (token ?? "").split(".");
    if (!id || !secret || extra.length > 0 || !OBJECT_ID.test(id)) throw KEY_INVALID();
    const vehicle = await Vehicle.findOne({ _id: id }).select("+trackingKeyHash +tripKeyHash tripKeyAt tripUserId tripPausedAt tripPauseReason tenantId number registrationNumber isActive speedLimitKmph").setOptions(ALL_TENANTS).lean();
    if (!vehicle?.isActive) throw KEY_INVALID();
    // The driver's link needs no sign-in, so what a sign-in is checked for (requireAuth, userFromToken) is looked at here: the school must
    // be live, or a suspended school's phones would keep sending positions and its live map would keep moving.
    const school = await Tenant.findById(vehicle.tenantId).select("isActive approvalStatus").lean();
    if (!school || !school.isActive || school.approvalStatus !== "approved") {
      throw ApiError.forbidden(`This school account is suspended. Please contact ${env.supportEmail}.`, "TENANT_INACTIVE");
    }
    // ... and the school's switches.
    const off = await disabledFeaturesOf(vehicle.tenantId);
    if (off.includes("busTracking") || off.includes("transport")) throw FEATURE_OFF();
    const given = Buffer.from(sha256(secret), "hex");
    const matches = (hash: string | null | undefined) => {
      const kept = Buffer.from(hash ?? "", "hex");
      return given.length === kept.length && timingSafeEqual(given, kept);
    };
    if (matches(vehicle.trackingKeyHash)) return vehicle;
    // A trip's key stops with the trip, after TRIP_MAX_HOURS, and with its driver's login.
    if (matches(vehicle.tripKeyHash) && tripStillRunning(vehicle.tripKeyAt) && (await User.exists({ _id: vehicle.tripUserId, isActive: true }))) return vehicle;
    throw KEY_INVALID();
  }

  /** What the driver's page shows once the link is accepted: which vehicle this phone is, and its routes. */
  static async session(token: string | null | undefined) {
    const vehicle = await TrackingService.vehicleFromKey(token);
    const routes = await TransportRoute.find({ tenantId: vehicle.tenantId, vehicleId: vehicle._id, isActive: true }).select("name").sort({ name: 1 }).lean();
    return { vehicle: { id: vehicle._id.toString(), number: vehicle.number, registrationNumber: vehicle.registrationNumber }, routes: routes.map((r) => r.name) };
  }

  // ---- positions ----------------------------------------------------------------------------------------------------------------------
  /**
   * Keeps the phone's position as the vehicle's latest, adds its speed to the day's record and tells the school's open maps. A phone that
   * gives no speed gets one worked out from how far it moved.
   */
  static async ping(token: string | null | undefined, input: PingInput) {
    const vehicle = await TrackingService.vehicleFromKey(token);
    const filter = { tenantId: vehicle.tenantId, vehicleId: vehicle._id };
    const now = clock.now();
    const last = await VehiclePosition.findOne(filter).select("lat lng speedKmph recordedAt movedAt isLive").lean();
    const km = last ? kmBetween(last.lat, last.lng, input.lat, input.lng) : 0;
    if (last) TrackingService.refuseAJump(last.recordedAt, km, now);

    const moved = !last || km > 0;
    const speed = input.speedKmph ?? estimateSpeed(last, km, input.accuracy, now);
    const movedAt = moved ? now : (last!.movedAt ?? last!.recordedAt);
    const set = { lat: input.lat, lng: input.lng, speedKmph: speed, heading: input.heading, accuracy: input.accuracy, recordedAt: now, movedAt, isLive: true };
    const save = () => VehiclePosition.findOneAndUpdate(filter, { $set: set }, { upsert: true, new: true }).lean();
    // Two first pings at once can both try to add the vehicle's row: the unique index lets one win, the other just updates it.
    const saved = await save().catch((err) => ((err as { code?: number }).code === 11000 ? save() : Promise.reject(err)));
    const today = await SpeedService.record(vehicle, heldSpeed(last, speed, moved, input.accuracy, now), input, now);
    pushToTracking(vehicle.tenantId.toString(), "vehicle:position", { vehicleId: vehicle._id.toString(), position: positionDto(saved!, now), today, paused: pausedOf(vehicle) });
  }

  /**
   * A bus cannot be 1000 km from where it was a minute ago. Such a reading (a stolen or guessed link, or a phone's wrong fix) would put the vehicle
   * on every parent's map in the wrong place, so it is refused and the last good position stays.
   */
  private static refuseAJump(lastAt: Date, km: number, now: Date) {
    const hours = (now.getTime() - lastAt.getTime()) / 3_600_000;
    if (km > MIN_JUMP_KM && km / Math.max(hours, 1 / 3600) > MAX_SPEED_KMPH) {
      throw ApiError.badRequest("That position is too far from the last one to be right. It was not used.", "TRACKING_POSITION_JUMP");
    }
  }

  /** The driver ends the trip: the vehicle shows as offline at once, not after two quiet minutes. */
  static async stop(token: string | null | undefined) {
    const vehicle = await TrackingService.vehicleFromKey(token);
    await TrackingService.goOffline(vehicle.tenantId, vehicle._id);
  }

  static async goOffline(school: Types.ObjectId, vehicleId: Types.ObjectId) {
    const saved = await VehiclePosition.findOneAndUpdate({ tenantId: school, vehicleId }, { $set: { isLive: false } }, { new: true }).lean();
    if (saved) pushToTracking(school.toString(), "vehicle:position", { vehicleId: vehicleId.toString(), position: positionDto(saved) });
  }

  /** Every vehicle of the school that is tracked (a driver link, or trips from the app), with its last position (null while it has never reported) and who runs it. */
  static async live(tenantId: string) {
    const school = asId(tenantId);
    const [positions, vehicles, todays] = await Promise.all([
      VehiclePosition.find({ tenantId: school }).lean(),
      Vehicle.find({ tenantId: school, isActive: true, $or: [{ trackingKeyAt: { $ne: null } }, { appTrackedAt: { $ne: null } }] }).select("number registrationNumber type speedLimitKmph tripKeyAt tripUserId tripPausedAt tripPauseReason").sort({ number: 1 }).lean(),
      SpeedService.today(school),
    ]);
    const byVehicle = new Map(positions.map((p) => [p.vehicleId.toString(), p]));
    const ids = vehicles.map((v) => v._id);
    const routes = ids.length ? await TransportRoute.find({ tenantId: school, isActive: true, vehicleId: { $in: ids } }).select("name vehicleId").sort({ name: 1 }).lean() : [];
    // A vehicle's driver of the day: its own, or whoever stands in for them today.
    const drivers = await driversOfVehicles(school, ids);
    // Who is on the road now: a ride passed to another driver is theirs, not the route's.
    const onTrip = vehicles.flatMap((v) => (v.tripUserId && tripStillRunning(v.tripKeyAt) ? [v.tripUserId] : []));
    const members = onTrip.length ? await StaffMember.find({ tenantId: school, userId: { $in: onTrip } }).select("name mobile userId").lean() : [];
    const atWheel = new Map(members.map((m) => [m.userId!.toString(), { name: m.name, mobile: m.mobile ?? "" }]));
    const now = clock.now();
    return {
      liveWithinSeconds: LIVE_WITHIN_SECONDS,
      items: vehicles.map((v) => {
        const mine = routes.filter((r) => r.vehicleId?.toString() === v._id.toString());
        const driving = drivers.get(v._id.toString());
        const atDesk = driving ? (driving.today ?? driving.owner) : null;
        const p = byVehicle.get(v._id.toString());
        return {
          vehicleId: v._id.toString(),
          number: v.number,
          registrationNumber: v.registrationNumber,
          type: v.type,
          routes: mine.map((r) => r.name),
          driver: (v.tripUserId && tripStillRunning(v.tripKeyAt) ? atWheel.get(v.tripUserId.toString()) : undefined) ?? (atDesk ? { name: atDesk.name, mobile: atDesk.mobile } : null),
          paused: pausedOf(v),
          position: p ? positionDto(p, now) : null,
          speedLimitKmph: limitOf(v),
          today: todays.get(v._id.toString()) ?? todayDto(null),
        };
      }),
    };
  }
}
