/**
 * Transport (2026-11-10): the school's vehicles (a bus, a van), the people who run them (drivers and attendants) and the routes (the stops,
 * the times, which vehicle and which people). One school's own list, the same every year (no academic year on these records).
 */

export const VEHICLE_TYPES = ["bus", "mini_bus", "van", "auto", "other"] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];
export const VEHICLE_TYPE_LABELS: Record<VehicleType, string> = { bus: "Bus", mini_bus: "Mini bus", van: "Van", auto: "Auto / e-rickshaw", other: "Other" };

/** A driver drives; an attendant (conductor, bus aunty / uncle) rides along and looks after the children. */
export const CREW_ROLES = ["driver", "attendant"] as const;
export type CrewRole = (typeof CREW_ROLES)[number];

/** The papers a vehicle must keep valid, as the law asks in India: the fields of Vehicle that hold their last day. */
export const VEHICLE_DOCUMENTS = [
  { key: "insuranceExpiry", label: "Insurance" },
  { key: "fitnessExpiry", label: "Fitness certificate" },
  { key: "pollutionExpiry", label: "Pollution (PUC)" },
  { key: "permitExpiry", label: "Permit" },
] as const;
export type VehicleDocumentKey = (typeof VEHICLE_DOCUMENTS)[number]["key"];

/** A paper that ends within this many days is "soon" (amber); one that has ended is "expired" (red). */
export const EXPIRY_SOON_DAYS = 30;

export const MAX_VEHICLES = 200;
export const MAX_CREW = 300;
export const MAX_ROUTES = 200;
export const MAX_STOPS = 60;
export const MAX_NAME = 60;
/** A place a route starts from or ends at: two of them and " to " make the route's name (up to 100 characters). */
export const MAX_PLACE = 45;
export const MAX_NOTES = 300;
export const MAX_SEATS = 120;

/**
 * Live tracking (2026-11-19): the driver's phone sends its position while a trip runs; the school's office watches the vehicles on a map.
 * The driver does not sign in: the school gives each vehicle a private link whose secret is checked on every ping.
 */
/** A vehicle that has not reported for this long is shown as "offline" (the phone was locked, lost signal, or the trip ended). */
export const LIVE_WITHIN_SECONDS = 120;
/** A trip started from the driver's app ends by itself after this long, so a forgotten one does not go on all night. */
export const TRIP_MAX_HOURS = 12;
/** A position older than this is thrown away on its own (the collection keeps one row per vehicle, so this only clears vehicles gone quiet). */
export const POSITION_KEEP_DAYS = 30;

/** A school vehicle's speed limit unless the school gives it another one (km/h): the usual figure for school buses in India. */
export const DEFAULT_SPEED_LIMIT_KMPH = 40;
export const MIN_SPEED_LIMIT_KMPH = 10;
export const MAX_SPEED_LIMIT_KMPH = 120;
/** Over the limit again within this long is the same stretch of fast driving, not a new one. */
export const SPEED_SPELL_GAP_SECONDS = 120;
/** The school hears of one vehicle's over-speeding at most once in this long, so a driver who keeps at it does not flood the bell. */
export const SPEED_ALERT_GAP_MINUTES = 10;
/** One vehicle's day keeps this many stretches over the limit, and the days are kept this long. */
export const SPEED_LOG_MAX_SPELLS = 100;
export const SPEED_LOG_KEEP_DAYS = 90;
/** A day's ride passed to another driver is remembered this long. */
export const TRIP_HANDOVER_KEEP_DAYS = 90;
