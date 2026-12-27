import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { StaffMember } from "../../staff/models/StaffMember";
import { Teacher } from "../../staff/models/Teacher";
import { PersonRider, type PersonRiderKind } from "../models/PersonRider";
import { TransportRoute } from "../models/TransportRoute";
import { Vehicle } from "../models/Vehicle";
import { RiderService, type ChildBusDto } from "./rider.service";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(id.toString());
const PERSON_NOT_FOUND = (kind: PersonRiderKind) => ApiError.notFound(kind === "teacher" ? "Teacher not found" : "Staff member not found", kind === "teacher" ? "TEACHER_NOT_FOUND" : "STAFF_NOT_FOUND");

/** The bus of a teacher or a staff member as their own page says it. */
export interface PersonBusDto {
  routeId: string;
  routeName: string;
  vehicle: string | null;
}

/**
 * Which teachers and staff members ride which route (2026-12-15, owner): the school gives the person a route (no boarding stop), the same way
 * it gives a student one, and the person sees that route's bus live when they sign in (`mine`). One bus per person.
 */
export class PersonRiderService {
  private static async assertPerson(school: Types.ObjectId, kind: PersonRiderKind, id: string) {
    const found = Types.ObjectId.isValid(id) ? await (kind === "teacher" ? Teacher : StaffMember).exists({ _id: id, tenantId: school }) : null;
    if (!found) throw PERSON_NOT_FOUND(kind);
  }

  /** The bus a teacher or staff member rides now (null when none, or the route has since been closed). */
  static async of(tenantId: string, kind: PersonRiderKind, id: string): Promise<{ bus: PersonBusDto | null }> {
    const school = asId(tenantId);
    await PersonRiderService.assertPerson(school, kind, id);
    const rider = await PersonRider.findOne({ tenantId: school, kind, personId: id }).lean();
    const route = rider ? await TransportRoute.findOne({ _id: rider.routeId, tenantId: school, isActive: true }).select("name vehicleId").lean() : null;
    if (!route) return { bus: null };
    const vehicle = route.vehicleId ? await Vehicle.findOne({ _id: route.vehicleId, tenantId: school }).select("number").lean() : null;
    return { bus: { routeId: route._id.toString(), routeName: route.name, vehicle: vehicle?.number ?? null } };
  }

  /** Puts the person on an open route of the school (taking them off the one they rode), or off the bus (`routeId` null). */
  static async set(tenantId: string, kind: PersonRiderKind, id: string, routeId: string | null): Promise<{ bus: PersonBusDto | null }> {
    const school = asId(tenantId);
    await PersonRiderService.assertPerson(school, kind, id);
    if (routeId === null) await PersonRider.deleteOne({ tenantId: school, kind, personId: id });
    else {
      // A driver drives the bus: they are not given a seat on one (2026-12-27, owner). Taking one off stays possible.
      if (kind === "staff" && (await StaffMember.exists({ _id: id, tenantId: school, role: "driver" }))) {
        throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "routeId", message: "A driver drives the bus: a school bus is not given to them" }]);
      }
      const { route } = await RiderService.boarding(school, routeId, null);
      const save = () => PersonRider.findOneAndUpdate({ tenantId: school, kind, personId: id }, { $set: { routeId: route._id } }, { upsert: true, new: true });
      // Two at once can both try to make the row: the unique index lets one win, the other just updates it.
      await save().catch((err) => ((err as { code?: number }).code === 11000 ? save() : Promise.reject(err)));
    }
    return PersonRiderService.of(tenantId, kind, id);
  }

  /** The bus of whoever is signed in, when they are a teacher or a staff member who rides one: its route and where it is while it is live. */
  static async mine(tenantId: string, userId: string): Promise<ChildBusDto> {
    const school = asId(tenantId);
    const [teacher, member] = await Promise.all([Teacher.findOne({ tenantId: school, userId }).select("_id").lean(), StaffMember.findOne({ tenantId: school, userId }).select("_id").lean()]);
    const people = [...(teacher ? [{ kind: "teacher" as const, personId: teacher._id }] : []), ...(member ? [{ kind: "staff" as const, personId: member._id }] : [])];
    if (people.length === 0) return { assigned: false };
    const riders = await PersonRider.find({ tenantId: school, $or: people }).lean();
    for (const rider of riders) {
      const route = await TransportRoute.findOne({ _id: rider.routeId, tenantId: school, isActive: true }).lean();
      if (route) return RiderService.busView(school, route, "");
    }
    return { assigned: false };
  }
}
