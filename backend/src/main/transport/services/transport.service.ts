import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { StaffMember } from "../../staff/models/StaffMember";
import { StaffMemberService } from "../../staff/services/staffMember.service";
import type { Actor } from "../../staff/services/leaders.service";
import { assertOneSchool } from "../../staff/services/oneSchool";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { User } from "../../users/models/User";
import { EXPIRY_SOON_DAYS, MAX_CREW, MAX_ROUTES, MAX_VEHICLES, VEHICLE_DOCUMENTS, VEHICLE_TYPE_LABELS } from "../constants";
import { CrewMember, type ICrewMember } from "../models/CrewMember";
import { TransportRoute, type ITransportRoute } from "../models/TransportRoute";
import { Vehicle, type IVehicle } from "../models/Vehicle";
import { FROM_MESSAGE, TO_MESSAGE, VEHICLE_MESSAGE, type CrewInput, type CrewUpdate, type RouteInput, type RouteUpdate, type VehicleInput, type VehicleUpdate } from "../schemas/transport.schemas";
import { RiderService } from "./rider.service";
import { driversOfVehicles } from "./vehicleDriver";

type PaperStatus = "ok" | "soon" | "expired" | "missing";
export interface PaperDto {
  key: string;
  label: string;
  expiry: string | null;
  status: PaperStatus;
  /** Days left (negative once it has ended); null when no day was given. */
  daysLeft: number | null;
}

const keyOf = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();
const plateKey = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, "");
const asId = (id: string | Types.ObjectId) => new Types.ObjectId(id.toString());
/** Whether a driver can sign in to the app, and the staff record their login belongs to. */
interface CrewLogin {
  state: "none" | "invited" | "active";
  staffId: string | null;
  email: string | null;
}
/** Said under the email box when a driver's email, once given, is changed. */
export const EMAIL_KEPT_MESSAGE = "The email cannot be changed once it is given";
const NO_LOGIN: CrewLogin = { state: "none", staffId: null, email: null };
const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const dayNumber = (value: string) => Math.floor(new Date(`${value}T00:00:00.000Z`).getTime() / 86_400_000);

/** How a paper stands today: ended, ending within a month, fine, or not given. */
export function paperOf(key: string, label: string, expiry: string | null, today = todayInIndia()): PaperDto {
  if (!expiry) return { key, label, expiry: null, status: "missing", daysLeft: null };
  const daysLeft = dayNumber(expiry) - dayNumber(today);
  return { key, label, expiry, status: daysLeft < 0 ? "expired" : daysLeft <= EXPIRY_SOON_DAYS ? "soon" : "ok", daysLeft };
}

const PLATE_TAKEN = () => ApiError.conflict("A vehicle with this registration number is already in the list.", "PLATE_TAKEN", [{ path: "registrationNumber", message: "Another vehicle has this registration number" }]);
const NUMBER_TAKEN = () => ApiError.conflict("A vehicle with this number is already in the list.", "VEHICLE_NUMBER_TAKEN", [{ path: "number", message: "Another vehicle has this number" }]);
const MOBILE_TAKEN = (name: string) => ApiError.conflict(`${name} already has this mobile number.`, "CREW_MOBILE_TAKEN", [{ path: "mobile", message: `${name} already has this mobile number` }]);
const DRIVER_TAKEN = (name: string, vehicle: string) => ApiError.conflict(`${name} is already the driver of ${vehicle}.`, "DRIVER_ON_ANOTHER_VEHICLE", [{ path: "driverId", message: `${name} is already the driver of ${vehicle}` }]);
const VEHICLE_HAS_DRIVER = (vehicle: string, driver: string) =>
  ApiError.conflict(`${vehicle} already has a driver (${driver}). Use Change driver to put someone else on it.`, "VEHICLE_HAS_DRIVER", [{ path: "driverId", message: `${vehicle} already has ${driver} as its driver` }]);
const ROUTE_NAME_TAKEN = (path: "name" | "to" = "name") => ApiError.conflict("A route with this name is already in the list.", "ROUTE_NAME_TAKEN", [{ path, message: "Another route has this name" }]);
/** Lists by name read a number as a number: Route 2 comes before Route 10. */
const NUMBERS_AS_NUMBERS = { locale: "en", numericOrdering: true };
const duplicate = (err: unknown) => (err as { code?: number }).code === 11000;

export class TransportService {
  // ---- vehicles ---------------------------------------------------------------------------------------------------------------------
  private static vehicleDto(v: IVehicle, routes: { name: string }[] = [], driver: { _id: Types.ObjectId; name: string; mobile: string; isActive: boolean } | null = null) {
    const papers = VEHICLE_DOCUMENTS.map((d) => paperOf(d.key, d.label, v[d.key]));
    return {
      id: v._id.toString(),
      number: v.number,
      registrationNumber: v.registrationNumber,
      type: v.type,
      typeLabel: VEHICLE_TYPE_LABELS[v.type],
      seats: v.seats,
      model: v.model,
      insuranceExpiry: v.insuranceExpiry,
      fitnessExpiry: v.fitnessExpiry,
      pollutionExpiry: v.pollutionExpiry,
      permitExpiry: v.permitExpiry,
      notes: v.notes,
      isActive: v.isActive,
      driverId: v.driverId ? v.driverId.toString() : null,
      driver: driver ? { id: driver._id.toString(), name: driver.name, mobile: driver.mobile, isActive: driver.isActive } : null,
      /** True while the vehicle has a driver link in force (the link itself is shown only once, when it is made). */
      trackingOn: v.trackingKeyAt != null,
      /** The limit the school gave this vehicle; null for the usual school-bus limit. */
      speedLimitKmph: v.speedLimitKmph ?? null,
      papers,
      routes: routes.map((r) => r.name),
    };
  }

  static async listVehicles(tenantId: string, query: { search?: string; status: "active" | "inactive" | "all" }) {
    const school = asId(tenantId);
    const filter: Record<string, unknown> = { tenantId: school };
    if (query.status !== "all") filter.isActive = query.status === "active";
    if (query.search) {
      const re = new RegExp(escapeRe(query.search), "i");
      filter.$or = [{ number: re }, { registrationNumber: re }, { model: re }];
    }
    const [vehicles, routes] = await Promise.all([
      Vehicle.find(filter).collation(NUMBERS_AS_NUMBERS).sort({ numberKey: 1 }).lean(),
      TransportRoute.find({ tenantId: school, vehicleId: { $ne: null } }).select("name vehicleId").lean(),
    ]);
    const onRoutes = (id: Types.ObjectId) => routes.filter((r) => r.vehicleId?.equals(id));
    const drivers = await TransportService.driversOf(school, vehicles);
    return { items: vehicles.map((v) => TransportService.vehicleDto(v, onRoutes(v._id), v.driverId ? (drivers.get(v.driverId.toString()) ?? null) : null)) };
  }

  static async createVehicle(tenantId: string, input: VehicleInput) {
    const school = asId(tenantId);
    if ((await Vehicle.countDocuments({ tenantId: school })) >= MAX_VEHICLES) throw ApiError.badRequest(`A school can keep ${MAX_VEHICLES} vehicles.`, "TOO_MANY_VEHICLES");
    const driver = await TransportService.checkDriver(school, input.driverId, null);
    try {
      const made = await Vehicle.create({ ...input, tenantId: school, numberKey: keyOf(input.number), registrationKey: plateKey(input.registrationNumber) });
      return TransportService.vehicleDto(made.toObject(), [], driver);
    } catch (err) {
      throw await TransportService.vehicleClash(err, school, input);
    }
  }

  /** The drivers of these vehicles, by id. */
  private static async driversOf(school: Types.ObjectId, vehicles: { driverId?: Types.ObjectId | null }[]) {
    const ids = vehicles.flatMap((v) => (v.driverId ? [v.driverId] : []));
    const people = ids.length ? await CrewMember.find({ tenantId: school, _id: { $in: ids } }).select("name mobile isActive").lean() : [];
    return new Map(people.map((p) => [p._id.toString(), p]));
  }

  /**
   * A vehicle's driver must be a working driver of this school who is on no other vehicle: checked before anything is written (a refusal
   * leaves nothing behind; the unique index settles a race). Returns the driver for the answer.
   */
  private static async checkDriver(school: Types.ObjectId, driverId: string | null | undefined, vehicleId: string | null) {
    if (!driverId) return null;
    const driver = await CrewMember.findOne({ _id: driverId, tenantId: school, role: "driver", isActive: true }).select("name mobile isActive").lean();
    if (!driver) throw ApiError.badRequest("Choose a working driver of your school.", "TEAM_NOT_FOUND", [{ path: "driverId", message: "Choose a working driver of your school" }]);
    const holder = await Vehicle.findOne({ tenantId: school, driverId: driver._id, ...(vehicleId ? { _id: { $ne: asId(vehicleId) } } : {}) }).select("number").lean();
    if (holder) throw DRIVER_TAKEN(driver.name, holder.number);
    return driver;
  }

  static async updateVehicle(tenantId: string, id: string, input: VehicleUpdate) {
    const school = asId(tenantId);
    const current = await Vehicle.findOne({ _id: id, tenantId: school }).lean();
    if (!current) throw ApiError.notFound("Vehicle not found", "VEHICLE_NOT_FOUND");
    const set: Record<string, unknown> = { ...input };
    if (input.number !== undefined) set.numberKey = keyOf(input.number);
    if (input.registrationNumber !== undefined) set.registrationKey = plateKey(input.registrationNumber);
    // A vehicle that goes off the road lets its driver go; the same driver as before is not asked again.
    if (input.isActive === false) set.driverId = null;
    else if (input.driverId !== undefined && (input.driverId ?? null) !== (current.driverId?.toString() ?? null)) await TransportService.checkDriver(school, input.driverId, id);
    else delete set.driverId;
    try {
      const saved = await Vehicle.findOneAndUpdate({ _id: id, tenantId: school }, { $set: set }, { new: true }).lean();
      const routes = await TransportRoute.find({ tenantId: school, vehicleId: saved!._id }).select("name").lean();
      const driver = (await TransportService.driversOf(school, [saved!])).get(saved!.driverId?.toString() ?? "") ?? null;
      return TransportService.vehicleDto(saved!, routes, driver);
    } catch (err) {
      throw await TransportService.vehicleClash(err, school, input);
    }
  }

  private static async vehicleClash(err: unknown, school: Types.ObjectId, input: Partial<VehicleInput>) {
    if (!duplicate(err)) return err;
    const message = String((err as { message?: string }).message ?? "");
    if (message.includes("one_vehicle_per_driver")) {
      const driver = input.driverId ? await CrewMember.findOne({ _id: input.driverId, tenantId: school }).select("name").lean() : null;
      const holder = input.driverId ? await Vehicle.findOne({ tenantId: school, driverId: asId(input.driverId) }).select("number").lean() : null;
      return DRIVER_TAKEN(driver?.name ?? "This driver", holder?.number ?? "another vehicle");
    }
    return message.includes("one_vehicle_per_plate") || (input.registrationNumber && !message.includes("one_vehicle_per_number")) ? PLATE_TAKEN() : NUMBER_TAKEN();
  }

  static async deleteVehicle(tenantId: string, id: string) {
    const school = asId(tenantId);
    if (!(await Vehicle.exists({ _id: id, tenantId: school }))) throw ApiError.notFound("Vehicle not found", "VEHICLE_NOT_FOUND");
    if (await TransportRoute.exists({ tenantId: school, vehicleId: id })) {
      throw ApiError.conflict("This vehicle is on a route. Take it off the route first, or make it inactive.", "VEHICLE_IN_USE");
    }
    await Vehicle.deleteOne({ _id: id, tenantId: school });
  }

  // ---- drivers and attendants ---------------------------------------------------------------------------------------------------------
  private static crewDto(c: ICrewMember, routes: { name: string }[] = [], appLogin: CrewLogin = NO_LOGIN, vehicle: { _id: Types.ObjectId; number: string } | null = null) {
    return {
      appLogin,
      /** The vehicle they drive (a driver is on one at most). */
      vehicle: vehicle ? { id: vehicle._id.toString(), number: vehicle.number } : null,
      id: c._id.toString(),
      name: c.name,
      role: c.role,
      mobile: c.mobile,
      email: c.email ?? null,
      emergencyMobile: c.emergencyMobile,
      licenseNumber: c.licenseNumber,
      licenseExpiry: c.licenseExpiry,
      license: c.role === "driver" ? paperOf("licenseExpiry", "Licence", c.licenseExpiry) : null,
      address: c.address,
      joiningDate: c.joiningDate,
      notes: c.notes,
      isActive: c.isActive,
      routes: routes.map((r) => r.name),
    };
  }

  static async listCrew(tenantId: string, query: { search?: string; status: "active" | "inactive" | "all"; role: "driver" | "attendant" | "all" }) {
    const school = asId(tenantId);
    const filter: Record<string, unknown> = { tenantId: school };
    if (query.status !== "all") filter.isActive = query.status === "active";
    if (query.role !== "all") filter.role = query.role;
    if (query.search) {
      const re = new RegExp(escapeRe(query.search), "i");
      filter.$or = [{ name: re }, { mobile: re }, { email: re }, { licenseNumber: re }];
    }
    const [people, routes, vehicles] = await Promise.all([
      CrewMember.find(filter).collation({ locale: "en" }).sort({ name: 1 }).lean(),
      TransportRoute.find({ tenantId: school }).select("name vehicleId attendantId").lean(),
      Vehicle.find({ tenantId: school, driverId: { $type: "objectId" } }).select("number driverId").lean(),
    ]);
    // A driver runs the routes of their vehicle; an attendant the routes they are put on.
    const onRoutes = (id: Types.ObjectId) => {
      const own = vehicles.find((v) => v.driverId?.equals(id));
      return routes.filter((r) => r.attendantId?.equals(id) || (!!own && !!r.vehicleId && r.vehicleId.equals(own._id)));
    };
    const logins = await TransportService.appLogins(school, people);
    return { items: people.map((c) => TransportService.crewDto(c, onRoutes(c._id), logins.get(c.mobile), vehicles.find((v) => v.driverId?.equals(c._id)) ?? null)) };
  }

  /**
   * The staff record with a driver's mobile number is how they sign in to the app (services/trip.service.ts): whether it has a login, and
   * whether that login waits for its invitation to be opened.
   */
  private static async appLogins(school: Types.ObjectId, people: { role: string; mobile: string }[]): Promise<Map<string, CrewLogin>> {
    const mobiles = people.filter((p) => p.role === "driver").map((p) => p.mobile);
    if (mobiles.length === 0) return new Map();
    const members = await StaffMember.find({ tenantId: school, status: { $ne: "inactive" }, mobile: { $in: mobiles } }).select("mobile email userId").lean();
    const users = await User.find({ tenantId: school, _id: { $in: members.flatMap((m) => (m.userId ? [m.userId] : [])) }, isActive: true }).select("invitePending").lean();
    const userOf = new Map(users.map((u) => [u._id.toString(), u]));
    return new Map(
      members.map((m) => {
        const user = m.userId ? userOf.get(m.userId.toString()) : undefined;
        return [m.mobile!, { state: user ? (user.invitePending ? ("invited" as const) : ("active" as const)) : ("none" as const), staffId: m._id.toString(), email: m.email ?? null }];
      })
    );
  }

  /**
   * Adds a driver or an attendant. `giveLogin` (2026-12-15, a driver with an email) also makes them a staff member, post Driver, with the
   * login invitation sent to that email: the staff record is what the app signs a driver in by (services/trip.service.ts). No transactions: if
   * the staff step is refused (the email is somebody's login, the mobile is already a staff member's), the driver just made is taken away again.
   */
  static async createCrew(tenantId: string, input: CrewInput & { giveLogin?: boolean }, actor?: Actor) {
    const school = asId(tenantId);
    const { giveLogin, ...details } = input;
    if ((await CrewMember.countDocuments({ tenantId: school })) >= MAX_CREW) throw ApiError.badRequest(`A school can keep ${MAX_CREW} drivers and attendants.`, "TOO_MANY_CREW");
    await assertOneSchool(tenantId, { mobile: details.mobile, email: giveLogin ? details.email : undefined, active: true });
    let made;
    try {
      made = await CrewMember.create({ ...details, tenantId: school });
    } catch (err) {
      throw await TransportService.crewClash(err, school, details.mobile);
    }
    if (!giveLogin) return TransportService.crewDto(made.toObject());
    try {
      const staff = await StaffMemberService.create(tenantId, { name: details.name, role: "driver", mobile: details.mobile, email: details.email ?? undefined, giveLogin: true }, actor?.userId ?? null, actor);
      return { ...TransportService.crewDto(made.toObject(), [], { state: "invited", staffId: staff.id, email: details.email ?? null }), invite: staff.invite };
    } catch (err) {
      await CrewMember.deleteOne({ _id: made._id, tenantId: school });
      throw err;
    }
  }

  static async updateCrew(tenantId: string, id: string, input: CrewUpdate) {
    const school = asId(tenantId);
    const current = await CrewMember.findOne({ _id: id, tenantId: school }).select("mobile email isActive").lean();
    if (!current) throw ApiError.notFound("Driver or attendant not found", "CREW_NOT_FOUND");
    await TransportService.assertEmailKept(school, current, input.email);
    await assertOneSchool(tenantId, { mobile: input.mobile ?? current.mobile, active: input.isActive ?? current.isActive }, { mobile: current.mobile, active: current.isActive });
    try {
      const saved = await CrewMember.findOneAndUpdate({ _id: id, tenantId: school }, { $set: input }, { new: true }).lean();
      // A driver who leaves lets go of their vehicle.
      if (input.isActive === false) await Vehicle.updateMany({ tenantId: school, driverId: asId(id) }, { $set: { driverId: null } });
      const vehicle = await Vehicle.findOne({ tenantId: school, driverId: asId(id) }).select("number").lean();
      const routes = await TransportRoute.find({ tenantId: school, $or: [{ attendantId: id }, ...(vehicle ? [{ vehicleId: vehicle._id }] : [])] }).select("name").lean();
      return TransportService.crewDto(saved!, routes, NO_LOGIN, vehicle);
    } catch (err) {
      throw await TransportService.crewClash(err, school, input.mobile);
    }
  }

  /**
   * The email is the driver's login, so once it is given (on the driver, or on the staff record the app login belongs to) it is never changed:
   * only the same email may be sent again. A driver with none may be given one, once.
   */
  private static async assertEmailKept(school: Types.ObjectId, current: { mobile: string; email?: string | null }, next: string | null | undefined) {
    if (next === undefined) return;
    let given = current.email ?? null;
    if (!given) {
      const member = await StaffMember.findOne({ tenantId: school, status: { $ne: "inactive" }, mobile: current.mobile }).select("email").lean();
      given = member?.email ?? null;
    }
    if (given && next !== given) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "email", message: EMAIL_KEPT_MESSAGE }]);
  }

  private static async crewClash(err: unknown, school: Types.ObjectId, mobile?: string) {
    if (!duplicate(err) || !mobile) return err;
    const holder = await CrewMember.findOne({ tenantId: school, mobile }).select("name").lean();
    return MOBILE_TAKEN(holder?.name ?? "Someone");
  }

  static async deleteCrew(tenantId: string, id: string) {
    const school = asId(tenantId);
    if (!(await CrewMember.exists({ _id: id, tenantId: school }))) throw ApiError.notFound("Driver or attendant not found", "CREW_NOT_FOUND");
    if (await TransportRoute.exists({ tenantId: school, attendantId: id })) {
      throw ApiError.conflict("This person is on a route. Take them off the route first, or make them inactive.", "CREW_IN_USE");
    }
    if (await Vehicle.exists({ tenantId: school, driverId: asId(id) })) {
      throw ApiError.conflict("This person drives a vehicle. Take them off the vehicle first, or make them inactive.", "CREW_IN_USE");
    }
    await CrewMember.deleteOne({ _id: id, tenantId: school });
  }

  // ---- routes --------------------------------------------------------------------------------------------------------------------------
  /** The vehicle and attendant of a route must be this school's, and the person must be the right kind (its driver is its vehicle's). */
  private static async checkTeam(school: Types.ObjectId, input: { vehicleId?: string | null; attendantId?: string | null }) {
    const problems: { path: string; message: string }[] = [];
    if (input.vehicleId && !(await Vehicle.exists({ _id: input.vehicleId, tenantId: school }))) problems.push({ path: "vehicleId", message: "Choose a vehicle of your school" });
    if (input.attendantId && !(await CrewMember.exists({ _id: input.attendantId, tenantId: school, role: "attendant" }))) problems.push({ path: "attendantId", message: "Choose an attendant of your school" });
    if (problems.length > 0) throw ApiError.badRequest("Choose the vehicle and the attendant from your school's lists.", "TEAM_NOT_FOUND", problems);
  }

  private static async routeDtos(school: Types.ObjectId, routes: ITransportRoute[]) {
    const ids = (pick: (r: ITransportRoute) => Types.ObjectId | null) => routes.flatMap((r) => (pick(r) ? [pick(r)!] : []));
    const [vehicles, people, drivers] = await Promise.all([
      Vehicle.find({ tenantId: school, _id: { $in: ids((r) => r.vehicleId) } }).select("number registrationNumber seats isActive").lean(),
      CrewMember.find({ tenantId: school, _id: { $in: ids((r) => r.attendantId) } }).select("name mobile isActive").lean(),
      driversOfVehicles(school, ids((r) => r.vehicleId)),
    ]);
    const vehicle = new Map(vehicles.map((v) => [v._id.toString(), v]));
    const person = new Map(people.map((p) => [p._id.toString(), p]));
    const riders = await RiderService.countByRoute(school, routes.map((r) => r._id));
    return routes.map((r) => {
      const v = r.vehicleId ? vehicle.get(r.vehicleId.toString()) : undefined;
      const d = r.vehicleId ? drivers.get(r.vehicleId.toString()) : undefined;
      const a = r.attendantId ? person.get(r.attendantId.toString()) : undefined;
      return {
        id: r._id.toString(),
        name: r.name,
        from: r.from ?? null,
        to: r.to ?? null,
        vehicleId: r.vehicleId?.toString() ?? null,
        vehicle: v ? { id: v._id.toString(), number: v.number, registrationNumber: v.registrationNumber, seats: v.seats, isActive: v.isActive } : null,
        /** The driver of its vehicle (permanent), and who stands in for them today, with the reason (empty when none was given). */
        driverId: d?.owner?.id ?? null,
        driver: d?.owner ?? null,
        cover: d?.today ?? null,
        attendantId: r.attendantId?.toString() ?? null,
        attendant: a ? { id: a._id.toString(), name: a.name, mobile: a.mobile, isActive: a.isActive } : null,
        morningStart: r.morningStart,
        afternoonStart: r.afternoonStart,
        stops: r.stops.map((s) => ({ name: s.name, pickupTime: s.pickupTime, dropTime: s.dropTime, fee: s.fee })),
        notes: r.notes,
        isActive: r.isActive,
        /** How many students ride it (Students on a route: docs/transport.md). */
        riders: riders.get(r._id.toString()) ?? 0,
      };
    });
  }

  static async listRoutes(tenantId: string, query: { search?: string; status: "active" | "inactive" | "all" }) {
    const school = asId(tenantId);
    const filter: Record<string, unknown> = { tenantId: school };
    if (query.status !== "all") filter.isActive = query.status === "active";
    if (query.search) {
      const re = new RegExp(escapeRe(query.search), "i");
      filter.$or = [{ name: re }, { "stops.name": re }];
    }
    return { items: await TransportService.routeDtos(school, await TransportRoute.find(filter).collation(NUMBERS_AS_NUMBERS).sort({ nameKey: 1 }).lean()) };
  }

  static async createRoute(tenantId: string, input: RouteInput) {
    const school = asId(tenantId);
    if ((await TransportRoute.countDocuments({ tenantId: school })) >= MAX_ROUTES) throw ApiError.badRequest(`A school can keep ${MAX_ROUTES} routes.`, "TOO_MANY_ROUTES");
    await TransportService.checkTeam(school, input);
    await TransportService.checkRouteDriver(school, input.vehicleId, input.driverId);
    const name = input.from && input.to ? `${input.from} to ${input.to}` : input.name!;
    const { driverId, ...fields } = input;
    let made;
    try {
      made = await TransportRoute.create({ ...fields, name, from: input.from ?? null, to: input.to ?? null, tenantId: school, nameKey: keyOf(name) });
    } catch (err) {
      throw duplicate(err) ? ROUTE_NAME_TAKEN(input.from && input.to ? "to" : "name") : err;
    }
    // The route is made first (a name already taken is the likely refusal); if the driver then cannot be put on the vehicle (a race), the route is taken back.
    try {
      await TransportService.giveVehicleDriver(school, input.vehicleId, driverId);
    } catch (err) {
      await TransportRoute.deleteOne({ _id: made._id, tenantId: school });
      throw err;
    }
    return (await TransportService.routeDtos(school, [made.toObject()]))[0];
  }

  /**
   * A driver sent with a route goes to the route's vehicle, only when the vehicle has none (a vehicle with another driver is changed from "Change
   * driver", never silently here). Checked before anything is written. The vehicle comes from the request or, on a change, from the route itself.
   */
  private static async checkRouteDriver(school: Types.ObjectId, vehicleId: string | null | undefined, driverId: string | null | undefined) {
    if (!driverId) return;
    if (!vehicleId) throw ApiError.badRequest("Choose the vehicle first.", "VALIDATION_ERROR", [{ path: "driverId", message: "Choose the vehicle first" }]);
    const vehicle = await Vehicle.findOne({ _id: vehicleId, tenantId: school }).select("number driverId").lean();
    if (!vehicle) return; // checkTeam has refused an unknown vehicle already
    if (vehicle.driverId && vehicle.driverId.toString() === driverId) return;
    if (vehicle.driverId) {
      const has = await CrewMember.findOne({ _id: vehicle.driverId, tenantId: school }).select("name").lean();
      throw VEHICLE_HAS_DRIVER(vehicle.number, has?.name ?? "a driver");
    }
    await TransportService.checkDriver(school, driverId, vehicleId);
  }

  private static async giveVehicleDriver(school: Types.ObjectId, vehicleId: string | null | undefined, driverId: string | null | undefined) {
    if (!vehicleId || !driverId) return;
    try {
      // Only a vehicle that still has none takes him (a race with another change leaves the other as it is).
      const set = await Vehicle.updateOne({ _id: vehicleId, tenantId: school, driverId: null }, { $set: { driverId: asId(driverId) } });
      if (set.matchedCount === 0 && !(await Vehicle.exists({ _id: vehicleId, tenantId: school, driverId: asId(driverId) }))) {
        throw ApiError.conflict("This vehicle has just been given another driver.", "VEHICLE_HAS_DRIVER");
      }
    } catch (err) {
      throw duplicate(err) ? await TransportService.vehicleClash(err, school, { driverId }) : err;
    }
  }

  static async updateRoute(tenantId: string, id: string, input: RouteUpdate) {
    const school = asId(tenantId);
    const current = await TransportRoute.findOne({ _id: id, tenantId: school }).select("from to vehicleId").lean();
    if (!current) throw ApiError.notFound("Route not found", "ROUTE_NOT_FOUND");
    await TransportService.checkTeam(school, input);
    // A route with its two places has a vehicle for good: it may be changed to another, not taken off.
    if (input.vehicleId === null && current.from && current.to) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "vehicleId", message: VEHICLE_MESSAGE }]);
    const vehicleId = input.vehicleId !== undefined ? input.vehicleId : (current.vehicleId?.toString() ?? null);
    await TransportService.checkRouteDriver(school, vehicleId, input.driverId);
    const { driverId, ...fields } = input;
    const set: Record<string, unknown> = { ...fields };
    if (input.from !== undefined || input.to !== undefined) {
      // The name follows the two places; a route made before they were asked needs both when either is changed.
      const from = input.from ?? current.from;
      const to = input.to ?? current.to;
      const missing = [...(from ? [] : [{ path: "from", message: FROM_MESSAGE }]), ...(to ? [] : [{ path: "to", message: TO_MESSAGE }])];
      if (missing.length > 0) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", missing);
      set.name = `${from} to ${to}`;
    }
    if (typeof set.name === "string") set.nameKey = keyOf(set.name);
    try {
      const saved = await TransportRoute.findOneAndUpdate({ _id: id, tenantId: school }, { $set: set }, { new: true }).lean();
      await TransportService.giveVehicleDriver(school, vehicleId, driverId);
      return (await TransportService.routeDtos(school, [saved!]))[0];
    } catch (err) {
      throw duplicate(err) ? ROUTE_NAME_TAKEN(input.from !== undefined || input.to !== undefined ? "to" : "name") : err;
    }
  }

  static async deleteRoute(tenantId: string, id: string) {
    const school = asId(tenantId);
    const gone = await TransportRoute.deleteOne({ _id: id, tenantId: school });
    if (gone.deletedCount === 0) throw ApiError.notFound("Route not found", "ROUTE_NOT_FOUND");
    // The students who rode it are off a bus that no longer exists (no transactions here: the route goes first, so a stray row is only ever harmless).
    await RiderService.clearRoute(school, asId(id));
  }

  // ---- the numbers on top, and what needs attention ----------------------------------------------------------------------------------
  /** Counts, and every paper (a vehicle's insurance, fitness, PUC, permit; a driver's licence) that has ended or ends within a month. */
  static async summary(tenantId: string) {
    const school = asId(tenantId);
    const [vehicles, crew, routes] = await Promise.all([
      Vehicle.find({ tenantId: school }).lean(),
      CrewMember.find({ tenantId: school }).lean(),
      TransportRoute.find({ tenantId: school }).select("isActive vehicleId stops").lean(),
    ]);
    const attention: { kind: "vehicle" | "driver"; id: string; who: string; what: string; expiry: string; status: "soon" | "expired"; daysLeft: number }[] = [];
    for (const v of vehicles.filter((x) => x.isActive)) {
      for (const d of VEHICLE_DOCUMENTS) {
        const p = paperOf(d.key, d.label, v[d.key]);
        if (p.status === "soon" || p.status === "expired") attention.push({ kind: "vehicle", id: v._id.toString(), who: `${v.number} (${v.registrationNumber})`, what: d.label, expiry: p.expiry!, status: p.status, daysLeft: p.daysLeft! });
      }
    }
    for (const c of crew.filter((x) => x.isActive && x.role === "driver")) {
      const p = paperOf("licenseExpiry", "Licence", c.licenseExpiry);
      if (p.status === "soon" || p.status === "expired") attention.push({ kind: "driver", id: c._id.toString(), who: c.name, what: "Licence", expiry: p.expiry!, status: p.status, daysLeft: p.daysLeft! });
    }
    attention.sort((a, b) => a.daysLeft - b.daysLeft);
    const active = routes.filter((r) => r.isActive);
    // A route is driven by the driver of its vehicle: it has none while it has no vehicle, or its vehicle has no driver.
    const driverOfVehicle = new Map(vehicles.map((v) => [v._id.toString(), v.driverId]));
    return {
      vehicles: { total: vehicles.filter((v) => v.isActive).length, seats: vehicles.filter((v) => v.isActive).reduce((n, v) => n + v.seats, 0), inactive: vehicles.filter((v) => !v.isActive).length },
      drivers: { total: crew.filter((c) => c.isActive && c.role === "driver").length, attendants: crew.filter((c) => c.isActive && c.role === "attendant").length },
      routes: { total: active.length, stops: active.reduce((n, r) => n + r.stops.length, 0), withoutVehicle: active.filter((r) => !r.vehicleId).length, withoutDriver: active.filter((r) => !r.vehicleId || !driverOfVehicle.get(r.vehicleId.toString())).length },
      attention: attention.slice(0, 30),
      attentionCount: attention.length,
    };
  }
}
