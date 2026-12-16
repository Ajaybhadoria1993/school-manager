import { ApiError } from "../../../utils/ApiError";
import { Tenant } from "../../tenants/models/Tenant";
import { kmBetween } from "../../../utils/geo";

/**
 * Teachers and staff mark themselves only at school (2026-12-16, docs/attendance.md > "Only at school"): within this many metres of the map
 * pin of their school, or of their branch. A school that has set no pin is not held to any place.
 */
export const AT_SCHOOL_METRES = 50;
/** A fix rougher than this says nothing about 50 metres (Wi-Fi or a mobile tower instead of GPS). */
export const ROUGHEST_METRES = 100;

export interface Spot {
  latitude: number;
  longitude: number;
  /** How many metres the device says it may be out. */
  accuracy: number;
}

/** The pin of this side of the school (every side holds its own branch's address), or null when none was set. */
async function pinOf(tenantId: string) {
  const address = (await Tenant.findById(tenantId).select("address").lean())?.address;
  return typeof address?.latitude === "number" && typeof address.longitude === "number" ? { latitude: address.latitude, longitude: address.longitude } : null;
}

/** Whether marking here is tied to a place (a pin is set). */
export async function hasSchoolPin(tenantId: string): Promise<boolean> {
  return (await pinOf(tenantId)) !== null;
}

/**
 * Refuses a mark made away from school. `LOCATION_NEEDED` is what tells the app and the website to read the device's location and send the
 * mark again, so nobody is asked for it where the school has no pin.
 */
export async function assertAtSchool(tenantId: string, spot: Spot | undefined): Promise<void> {
  const pin = await pinOf(tenantId);
  if (!pin) return;
  if (!spot) {
    throw ApiError.conflict("Attendance is marked only at school: allow location and try again. In the app, update it to the latest version if it does not ask.", "LOCATION_NEEDED");
  }
  if (spot.accuracy > ROUGHEST_METRES) {
    throw ApiError.conflict(`Your location is only accurate to about ${Math.round(spot.accuracy)} m. Turn on precise location (GPS), go near a window or outside, and try again.`, "LOCATION_NOT_EXACT");
  }
  const metres = Math.round(kmBetween(pin.latitude, pin.longitude, spot.latitude, spot.longitude) * 1000);
  if (metres > AT_SCHOOL_METRES) {
    const away = metres < 1000 ? `${metres} m` : `${(metres / 1000).toFixed(1)} km`;
    throw ApiError.conflict(`You are about ${away} from school. Attendance can be marked only within ${AT_SCHOOL_METRES} m of the school.`, "NOT_AT_SCHOOL");
  }
}
