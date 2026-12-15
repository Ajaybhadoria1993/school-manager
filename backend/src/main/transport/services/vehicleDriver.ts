import { Types } from "mongoose";
import { indiaNow } from "../../../utils/clock";
import { CrewMember } from "../models/CrewMember";
import { TripHandover } from "../models/TripHandover";
import { Vehicle } from "../models/Vehicle";

export interface DriverPerson {
  id: string;
  name: string;
  mobile: string;
  isActive: boolean;
}

/** Who drives a vehicle: the driver it has (its own, permanent), and who stands in for them today (a ride passed on for ONE day), if anyone. */
export interface VehicleDrivers {
  owner: DriverPerson | null;
  /** Today's stand-in and why (the reason may be empty); null when the vehicle's own driver drives it. */
  today: (DriverPerson & { reason: string }) | null;
}

/**
 * The drivers of these vehicles, by vehicle id. A vehicle has ONE driver of its own (`Vehicle.driverId`), so a route's driver is the driver of
 * its vehicle. For one day (`date`, today in India by default) the school or the driver may pass the ride to another driver
 * (`TripHandover`, never changing the vehicle itself): that driver is `today`. A pass made for a driver the vehicle no longer has is ignored.
 */
export async function driversOfVehicles(school: Types.ObjectId, vehicleIds: Types.ObjectId[], date = indiaNow().date): Promise<Map<string, VehicleDrivers>> {
  const out = new Map<string, VehicleDrivers>();
  if (vehicleIds.length === 0) return out;
  const [vehicles, passes] = await Promise.all([
    Vehicle.find({ tenantId: school, _id: { $in: vehicleIds } }).select("driverId").lean(),
    TripHandover.find({ tenantId: school, date, vehicleId: { $in: vehicleIds } }).lean(),
  ]);
  const ids = [...vehicles.flatMap((v) => (v.driverId ? [v.driverId] : [])), ...passes.map((p) => p.toCrewId)];
  const people = ids.length ? await CrewMember.find({ tenantId: school, _id: { $in: ids } }).select("name mobile isActive").lean() : [];
  const person = (id: Types.ObjectId | null | undefined): DriverPerson | null => {
    const p = id ? people.find((x) => x._id.equals(id)) : undefined;
    return p ? { id: p._id.toString(), name: p.name, mobile: p.mobile, isActive: p.isActive } : null;
  };
  for (const v of vehicles) {
    const pass = passes.find((p) => p.vehicleId.equals(v._id) && !!v.driverId && p.ownerCrewId.equals(v.driverId) && !p.toCrewId.equals(v.driverId));
    const stand = pass ? person(pass.toCrewId) : null;
    out.set(v._id.toString(), { owner: person(v.driverId), today: stand && pass ? { ...stand, reason: pass.reason ?? "" } : null });
  }
  return out;
}
