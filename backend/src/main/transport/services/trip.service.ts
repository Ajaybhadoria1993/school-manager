import { createHash, randomBytes } from "crypto";
import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { clock, indiaNow } from "../../../utils/clock";
import { Notify } from "../../notifications/services/events";
import { StaffMember } from "../../staff/models/StaffMember";
import { User } from "../../users/models/User";
import { CrewMember } from "../models/CrewMember";
import { TransportRoute, type ITransportRoute } from "../models/TransportRoute";
import { TripHandover } from "../models/TripHandover";
import { Vehicle } from "../models/Vehicle";
import type { HandoverInput } from "../schemas/transport.schemas";
import { TrackingService, tripStillRunning } from "./tracking.service";

const asId = (id: string) => new Types.ObjectId(id);
/** What a trip leaves on its vehicle, taken off when it ends. */
export const NO_TRIP = { tripKeyHash: null, tripKeyAt: null, tripUserId: null, tripPausedAt: null, tripPauseReason: null };

const notYours = (message: string) => ApiError.forbidden(message, "NOT_YOUR_VEHICLE");
const noTrip = () => ApiError.conflict("No trip is running. Start the trip first.", "NO_TRIP");

/**
 * The driver's trip from the staff app. The driver signs in with their own staff login; the school's Transport > Drivers record with the
 * **same mobile number** says who they are on the road, and the routes they drive say which vehicles they may start. A started trip gets a
 * key of its own, which the phone's background service sends with each position (the same ping as the driver's web link); ending the trip,
 * or starting it on another phone, makes that key useless. A running trip can be paused with the reason, and a driver can pass today's
 * ride to another driver (TripHandover).
 */
export class TripService {
  /** Who this login is as a driver: the vehicles they may start today, the ones they passed on, or in plain words why there is none. */
  private static async driverOf(school: Types.ObjectId, userId: string) {
    const member = await StaffMember.findOne({ tenantId: school, userId: asId(userId), status: "active" }).select("name mobile role").lean();
    const crew = member?.mobile ? await CrewMember.findOne({ tenantId: school, mobile: member.mobile, role: "driver", isActive: true }).select("name").lean() : null;
    const isDriver = !!member && (member.role === "driver" || !!crew);
    const none = (message: string | null) => ({ isDriver, message, crew: null, vehicles: [], givenAway: [] });
    if (!isDriver) return none(null);
    if (!member.mobile) return none("Your staff record has no mobile number. Ask the school to add it.");
    if (!crew) return none(`Ask the school to add you in Transport > Drivers with your mobile number ${member.mobile}.`);

    const date = indiaNow().date;
    const [own, handovers] = await Promise.all([
      TransportRoute.find({ tenantId: school, driverId: crew._id, isActive: true, vehicleId: { $ne: null } }).sort({ name: 1 }).lean(),
      TripHandover.find({ tenantId: school, date, $or: [{ ownerCrewId: crew._id }, { toCrewId: crew._id }] }).lean(),
    ]);
    const away = handovers.filter((h) => h.ownerCrewId.equals(crew._id) && !h.toCrewId.equals(crew._id));
    const received = handovers.filter((h) => h.toCrewId.equals(crew._id) && !h.ownerCrewId.equals(crew._id));
    const passed = received.length ? await TransportRoute.find({ tenantId: school, isActive: true, $or: received.map((h) => ({ vehicleId: h.vehicleId, driverId: h.ownerCrewId })) }).sort({ name: 1 }).lean() : [];
    const routes: ITransportRoute[] = [...own.filter((r) => !away.some((h) => h.vehicleId.equals(r.vehicleId!))), ...passed];

    const ids = [...routes.map((r) => r.vehicleId!), ...away.map((h) => h.vehicleId)];
    const found = ids.length ? await Vehicle.find({ tenantId: school, _id: { $in: ids }, isActive: true }).select("number registrationNumber").sort({ number: 1 }).lean() : [];
    const others = [...new Set([...received.map((h) => h.fromCrewId.toString()), ...away.map((h) => h.toCrewId.toString())])];
    const named = others.length ? await CrewMember.find({ tenantId: school, _id: { $in: others.map(asId) } }).select("name").lean() : [];
    const nameOf = new Map(named.map((c) => [c._id.toString(), c.name]));

    const vehicles = found.flatMap((v) => {
      const mine = routes.filter((r) => r.vehicleId!.equals(v._id));
      if (mine.length === 0) return [];
      const given = received.find((h) => h.vehicleId.equals(v._id));
      return [
        {
          id: v._id.toString(),
          number: v.number,
          registrationNumber: v.registrationNumber,
          routes: mine.map((r) => r.name),
          plan: mine.map((r) => ({ name: r.name, morningStart: r.morningStart, afternoonStart: r.afternoonStart, stops: r.stops.map((s) => ({ name: s.name, pickupTime: s.pickupTime, dropTime: s.dropTime })) })),
          from: given ? { name: nameOf.get(given.fromCrewId.toString()) ?? "another driver", reason: given.reason } : null,
        },
      ];
    });
    const givenAway = away.flatMap((h) => {
      const v = found.find((f) => f._id.equals(h.vehicleId));
      return v ? [{ vehicleId: v._id.toString(), number: v.number, toName: nameOf.get(h.toCrewId.toString()) ?? "another driver", reason: h.reason }] : [];
    });
    const message = vehicles.length === 0 && givenAway.length === 0 ? "You are not on a route with a vehicle yet. Ask the school to put you on one." : null;
    return { isDriver, message, crew: { id: crew._id, name: crew.name }, vehicles, givenAway };
  }

  /** The other drivers who can take a ride: working, and able to sign in to the app. */
  private static async others(school: Types.ObjectId, but: Types.ObjectId) {
    const crew = await CrewMember.find({ tenantId: school, role: "driver", isActive: true, _id: { $ne: but } }).select("name mobile").sort({ name: 1 }).lean();
    if (crew.length === 0) return [];
    const members = await StaffMember.find({ tenantId: school, status: "active", mobile: { $in: crew.map((c) => c.mobile) }, userId: { $type: "objectId" } }).select("mobile userId").lean();
    const users = await User.find({ tenantId: school, _id: { $in: members.map((m) => m.userId!) }, isActive: true, invitePending: { $ne: true } }).select("_id").lean();
    const open = new Set(users.map((u) => u._id.toString()));
    return crew.flatMap((c) => {
      const login = members.find((m) => m.mobile === c.mobile && open.has(m.userId!.toString()));
      return login ? [{ id: c._id.toString(), name: c.name, login: login.userId!.toString() }] : [];
    });
  }

  /** The vehicle a trip of this driver is running on, or null. */
  private static async runningOf(school: Types.ObjectId, userId: string) {
    const v = await Vehicle.findOne({ tenantId: school, tripUserId: asId(userId) }).select("number tripKeyAt tripPausedAt tripPauseReason").lean();
    return v && tripStillRunning(v.tripKeyAt) ? v : null;
  }

  /** What the app's "My trip" card shows. */
  static async mine(tenantId: string, userId: string) {
    const school = asId(tenantId);
    const [{ crew, ...driver }, v] = await Promise.all([TripService.driverOf(school, userId), TripService.runningOf(school, userId)]);
    const drivers = crew ? (await TripService.others(school, crew.id)).map(({ id, name }) => ({ id, name })) : [];
    const running = v ? { vehicleId: v._id.toString(), startedAt: v.tripKeyAt!.toISOString(), paused: v.tripPausedAt ? { since: v.tripPausedAt.toISOString(), reason: v.tripPauseReason ?? "" } : null } : null;
    return { ...driver, drivers, running };
  }

  /** Starts a trip on one of the driver's vehicles and hands the phone its key (shown once; only its hash is kept). */
  static async start(tenantId: string, userId: string, vehicleId: string) {
    const school = asId(tenantId);
    const driver = await TripService.driverOf(school, userId);
    const vehicle = driver.vehicles.find((v) => v.id === vehicleId);
    if (!vehicle) throw notYours(driver.message ?? "You are not the driver of this vehicle today.");

    await TripService.end(tenantId, userId); // one driver drives one vehicle at a time
    const secret = randomBytes(24).toString("base64url");
    const startedAt = clock.now();
    await Vehicle.updateOne(
      { _id: asId(vehicleId), tenantId: school },
      { $set: { ...NO_TRIP, tripKeyHash: createHash("sha256").update(secret).digest("hex"), tripKeyAt: startedAt, tripUserId: asId(userId), appTrackedAt: startedAt } }
    );
    return { key: `${vehicleId}.${secret}`, vehicle: { id: vehicle.id, number: vehicle.number }, startedAt: startedAt.toISOString() };
  }

  /** Ends this driver's trip: the vehicle shows as offline at once. Harmless when no trip is running. */
  static async end(tenantId: string, userId: string) {
    const school = asId(tenantId);
    const running = await Vehicle.find({ tenantId: school, tripUserId: asId(userId) }).select("_id").lean();
    for (const v of running) {
      await Vehicle.updateOne({ _id: v._id, tenantId: school }, { $set: NO_TRIP });
      await TrackingService.goOffline(school, v._id);
    }
  }

  /** The bus stops on the way (a puncture): the trip stays on, its position still shared, and the school is told why. */
  static async pause(tenantId: string, userId: string, reason: string) {
    const school = asId(tenantId);
    const v = await TripService.runningOf(school, userId);
    if (!v) throw noTrip();
    const done = await Vehicle.updateOne({ _id: v._id, tenantId: school, tripUserId: asId(userId), tripPausedAt: null }, { $set: { tripPausedAt: clock.now(), tripPauseReason: reason } });
    if (done.modifiedCount === 0) throw ApiError.conflict("The trip is paused already.", "TRIP_PAUSED");
    Notify.tripPaused(tenantId, userId, { number: v.number, reason });
  }

  static async resume(tenantId: string, userId: string) {
    const school = asId(tenantId);
    const v = await TripService.runningOf(school, userId);
    if (!v) throw noTrip();
    if (!v.tripPausedAt) throw ApiError.conflict("The trip is not paused.", "TRIP_NOT_PAUSED");
    await Vehicle.updateOne({ _id: v._id, tenantId: school, tripUserId: asId(userId) }, { $set: { tripPausedAt: null, tripPauseReason: null } });
    Notify.tripResumed(tenantId, userId, { number: v.number, minutes: Math.round((clock.now().getTime() - v.tripPausedAt.getTime()) / 60_000) });
  }

  /** Nobody else may be on the road with the vehicle while its ride changes hands. */
  private static async assertNotDriven(school: Types.ObjectId, vehicleId: Types.ObjectId, userId: string) {
    const v = await Vehicle.findOne({ _id: vehicleId, tenantId: school }).select("number tripKeyAt tripUserId").lean();
    if (v?.tripUserId && !v.tripUserId.equals(userId) && tripStillRunning(v.tripKeyAt)) throw ApiError.conflict(`A trip of ${v.number} is running now. It can change hands after it ends.`, "TRIP_RUNNING");
  }

  /** Today's ride of a vehicle goes to another driver, with the reason. A trip of it that this driver is running ends first. */
  static async handover(tenantId: string, userId: string, input: HandoverInput) {
    const school = asId(tenantId);
    const driver = await TripService.driverOf(school, userId);
    const vehicle = driver.vehicles.find((v) => v.id === input.vehicleId);
    if (!driver.crew || !vehicle) throw notYours(driver.message ?? "You are not the driver of this vehicle today.");
    const target = (await TripService.others(school, driver.crew.id)).find((d) => d.id === input.toDriverId);
    if (!target) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "toDriverId", message: "Choose another driver who can sign in to the app" }]);

    const vehicleId = asId(vehicle.id);
    await TripService.assertNotDriven(school, vehicleId, userId);
    if ((await TripService.runningOf(school, userId))?._id.equals(vehicleId)) await TripService.end(tenantId, userId);

    const date = indiaNow().date;
    const me = driver.crew.id;
    // Whose rides of this vehicle I hold today: my own route's, and any passed to me.
    const [own, passed] = await Promise.all([
      TransportRoute.exists({ tenantId: school, vehicleId, driverId: me, isActive: true }),
      TripHandover.find({ tenantId: school, date, vehicleId, toCrewId: me }).select("ownerCrewId").lean(),
    ]);
    const owners = new Map([...(own ? [me] : []), ...passed.map((h) => h.ownerCrewId)].map((id) => [id.toString(), id]));
    for (const ownerCrewId of owners.values()) {
      const ride = { tenantId: school, date, vehicleId, ownerCrewId };
      if (ownerCrewId.equals(target.id)) await TripHandover.deleteOne(ride); // back to the route's own driver
      else await TripHandover.updateOne(ride, { $set: { fromCrewId: me, toCrewId: asId(target.id), reason: input.reason }, $setOnInsert: { createdAt: clock.now() } }, { upsert: true });
    }
    Notify.rideGiven(tenantId, userId, { number: vehicle.number, from: driver.crew.name, to: target.name, toLogin: target.login, reason: input.reason });
  }

  /** The driver who passed today's ride on (or whose route it is) takes it back, while nobody is on the road with it. */
  static async takeBack(tenantId: string, userId: string, vehicleId: string) {
    const school = asId(tenantId);
    const driver = await TripService.driverOf(school, userId);
    const me = driver.crew?.id;
    const date = indiaNow().date;
    const rides = me ? await TripHandover.find({ tenantId: school, date, vehicleId: asId(vehicleId), toCrewId: { $ne: me }, $or: [{ ownerCrewId: me }, { fromCrewId: me }] }).lean() : [];
    if (!me || rides.length === 0) throw ApiError.notFound("There is no ride of yours to take back today.", "HANDOVER_NOT_FOUND");
    await TripService.assertNotDriven(school, asId(vehicleId), userId);

    for (const ride of rides) {
      const one = { _id: ride._id, tenantId: school };
      if (ride.ownerCrewId.equals(me)) await TripHandover.deleteOne(one);
      else await TripHandover.updateOne(one, { $set: { toCrewId: me } });
    }
    const [vehicle, holders] = await Promise.all([
      Vehicle.findOne({ _id: asId(vehicleId), tenantId: school }).select("number").lean(),
      TripService.others(school, me),
    ]);
    const holder = holders.find((d) => rides.some((r) => r.toCrewId.equals(d.id)));
    Notify.rideTakenBack(tenantId, userId, { number: vehicle?.number ?? "Vehicle", by: driver.crew!.name, holderLogin: holder?.login ?? null });
  }
}
