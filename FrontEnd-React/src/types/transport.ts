/** The school's transport (backend/src/main/transport): vehicles, the people who run them, and routes with stops. */

import type { LoginInvite } from "./staff";

export type VehicleType = "bus" | "mini_bus" | "van" | "auto" | "other";
export type CrewRole = "driver" | "attendant";
export type PaperStatus = "ok" | "soon" | "expired" | "missing";

/** One paper that must stay valid (a vehicle's insurance, a driver's licence) and how it stands today. */
export interface Paper {
  key: string;
  label: string;
  /** The last valid day, "2027-03-31"; null when not given. */
  expiry: string | null;
  status: PaperStatus;
  /** Days left (negative once it has ended); null when no day was given. */
  daysLeft: number | null;
}

export interface Vehicle {
  id: string;
  /** The school's own name for it: "Bus 1". */
  number: string;
  /** The number on its plate. */
  registrationNumber: string;
  type: VehicleType;
  typeLabel: string;
  seats: number;
  model: string | null;
  insuranceExpiry: string | null;
  fitnessExpiry: string | null;
  pollutionExpiry: string | null;
  permitExpiry: string | null;
  notes: string | null;
  isActive: boolean;
  /** Its own driver; one driver is on one vehicle at a time. */
  driverId: string | null;
  driver: { id: string; name: string; mobile: string; isActive: boolean } | null;
  /** True while the vehicle has a driver link in force (the live map listens for it). */
  trackingOn: boolean;
  /** The speed it should not go over (km/h); null for the usual school-bus limit, 40. */
  speedLimitKmph: number | null;
  papers: Paper[];
  /** The names of the routes it runs. */
  routes: string[];
}

export interface CrewMember {
  id: string;
  name: string;
  role: CrewRole;
  mobile: string;
  email: string | null;
  /** The vehicle they drive (a driver is on one at most); null for an attendant or a driver on none. */
  vehicle: { id: string; number: string } | null;
  /** The alternate number (the API keeps its first name). */
  emergencyMobile: string | null;
  licenseNumber: string | null;
  licenseExpiry: string | null;
  /** A driver's licence; null for an attendant. */
  license: Paper | null;
  address: string | null;
  joiningDate: string | null;
  notes: string | null;
  isActive: boolean;
  routes: string[];
  /** Whether this driver can sign in to the app, and the staff record the login belongs to. */
  appLogin: { state: "none" | "invited" | "active"; staffId: string | null; email: string | null };
  /** Only in the answer to Add driver with Give login access ticked: where the invitation went. */
  invite?: LoginInvite;
}

export interface RouteStop {
  name: string;
  /** "07:10", 24 hours; null when not given. */
  pickupTime: string | null;
  dropTime: string | null;
  /** The monthly fee for a child who boards here (rupees). */
  fee: number | null;
}

export interface TransportRoute {
  id: string;
  /** "Arera Colony to School": made from the two places. */
  name: string;
  /** The two places; null on an older route that has only a name. */
  from: string | null;
  to: string | null;
  vehicleId: string | null;
  vehicle: { id: string; number: string; registrationNumber: string; seats: number; isActive: boolean } | null;
  driverId: string | null;
  /** The driver of the route's vehicle (a route has none of its own). */
  driver: { id: string; name: string; mobile: string; isActive: boolean } | null;
  /** Who drives it today instead, with the reason (empty when none was given); null on a day with the usual driver. */
  cover: { id: string; name: string; mobile: string; isActive: boolean; reason: string } | null;
  attendantId: string | null;
  attendant: { id: string; name: string; mobile: string; isActive: boolean } | null;
  morningStart: string | null;
  afternoonStart: string | null;
  stops: RouteStop[];
  notes: string | null;
  isActive: boolean;
  /** How many students ride it. */
  riders: number;
}

/** A student on a route and the stop they board at. */
export interface Rider {
  studentId: string;
  name: string;
  admissionNumber: string;
  /** "Class 5 - A"; null when they have no class this year. */
  classLabel: string | null;
  stopName: string;
  /** False when the stop was renamed or taken off the route since. */
  stopKnown: boolean;
  /** Whom to call about the child; missing from an older server. */
  parent?: { name: string | null; mobile: string | null } | null;
}

export interface RouteRiders {
  route: { id: string; name: string; isActive: boolean; stops: string[] };
  /** The seats of the route's vehicle; null when it has none yet. */
  seats: number | null;
  items: Rider[];
}

/** A student the school may put on a route, with the bus they already ride. */
export interface StudentChoice {
  id: string;
  name: string;
  admissionNumber: string;
  classLabel: string | null;
  route: string | null;
}

/** A paper that has ended or ends within a month. */
export interface AttentionItem {
  kind: "vehicle" | "driver";
  id: string;
  who: string;
  what: string;
  expiry: string;
  status: "soon" | "expired";
  daysLeft: number;
}

export interface TransportSummary {
  vehicles: { total: number; seats: number; inactive: number };
  drivers: { total: number; attendants: number };
  routes: { total: number; stops: number; withoutVehicle: number; withoutDriver: number };
  attention: AttentionItem[];
  attentionCount: number;
}

export type TransportStatus = "active" | "inactive" | "all";

/** What a vehicle is saved with (empty days and notes are sent as empty text; the server reads them as none). */
export interface VehicleBody {
  number: string;
  registrationNumber: string;
  type: VehicleType;
  seats: number | string;
  model: string;
  insuranceExpiry: string;
  fitnessExpiry: string;
  pollutionExpiry: string;
  permitExpiry: string;
  notes: string;
  /** Empty for the usual school-bus limit. */
  speedLimitKmph: number | string;
  /** The vehicle's own driver; empty for none yet. */
  driverId: string;
  isActive?: boolean;
}

export interface CrewBody {
  name: string;
  role: CrewRole;
  mobile: string;
  email: string;
  /** The alternate number (the API keeps its first name). */
  emergencyMobile: string;
  licenseNumber: string;
  licenseExpiry: string;
  address: string;
  joiningDate: string;
  isActive?: boolean;
  /** Only when adding a driver: make them a staff member with an app login; their email gets the invitation. */
  giveLogin?: boolean;
}

export interface RouteBody {
  from: string;
  to: string;
  vehicleId: string | null;
  /** Only for a vehicle that has no driver yet: this driver becomes the vehicle's driver. */
  driverId?: string | null;
  attendantId: string | null;
  morningStart: string;
  afternoonStart: string;
  stops: { name: string; pickupTime: string; dropTime: string; fee: string }[];
  notes: string;
  isActive?: boolean;
}

// ---- live tracking (backend/src/main/transport/services/tracking.service.ts) ---------------------------------------------------------

/** "live": reported recently on a trip that has not ended. "offline": the trip ended, or the phone has gone quiet. */
export type PositionStatus = "live" | "offline";

export interface VehiclePosition {
  lat: number;
  lng: number;
  /** Kilometres per hour; null when the phone could not tell. */
  speedKmph: number | null;
  /** Degrees clockwise from north; null when unknown. */
  heading: number | null;
  /** Metres: how far off the phone thinks the point may be. */
  accuracy: number | null;
  recordedAt: string;
  /** How old it was when the server answered. */
  ageSeconds: number;
  status: PositionStatus;
}

/** How fast a vehicle has been today: its top speed and how many times it went over its limit. */
export interface SpeedToday {
  topSpeedKmph: number;
  overCount: number;
}

/** One vehicle's day with speeding in it. A "spell" is one stretch over the limit, placed where it was fastest. */
export interface SpeedingDay {
  vehicleId: string;
  number: string;
  registrationNumber: string;
  /** "2026-12-14", India. */
  date: string;
  limitKmph: number;
  topSpeedKmph: number;
  spells: { from: string; to: string; topSpeedKmph: number; lat: number; lng: number }[];
}

export interface SpeedingLog {
  days: number;
  items: SpeedingDay[];
}

/** A vehicle with a driver link, with who runs it and where it was last seen (null while it has never reported). */
export interface LiveVehicle {
  vehicleId: string;
  number: string;
  registrationNumber: string;
  type: VehicleType;
  routes: string[];
  driver: { name: string; mobile: string } | null;
  position: VehiclePosition | null;
  speedLimitKmph: number;
  today: SpeedToday;
  /** Set while the running trip is paused: since when, and the driver's reason. */
  paused: PausedTrip | null;
}

export interface PausedTrip {
  since: string;
  reason: string;
}

export interface LiveTracking {
  /** A vehicle quiet for longer than this many seconds is shown as offline. */
  liveWithinSeconds: number;
  items: LiveVehicle[];
}

/** What the socket pushes for each new position. */
export interface PositionPush {
  vehicleId: string;
  position: VehiclePosition;
  /** Today's figures, when the push comes from the phone (not from a trip ending). */
  today?: SpeedToday;
  paused?: PausedTrip | null;
}

/** What the driver's page learns once its link is accepted. */
export interface DriverSession {
  vehicle: { id: string; number: string; registrationNumber: string };
  routes: string[];
}

// ---- the driver's own trip (backend/src/main/transport/services/trip.service.ts) -------------------------------------------------------

export interface TripRoute {
  name: string;
  from: string | null;
  to: string | null;
  morningStart: string | null;
  afternoonStart: string | null;
  stops: { name: string; pickupTime: string | null; dropTime: string | null }[];
}

export interface TripVehicle {
  id: string;
  number: string;
  registrationNumber: string;
  routes: string[];
  plan: TripRoute[];
  /** The driver of this vehicle (the signed-in driver). */
  driver: { name: string; mobile: string };
  /** Children placed on its routes. */
  students: number;
  speedLimitKmph: number;
  /** Where the vehicle was last seen; null while it has never reported. */
  position: { lat: number; lng: number; speedKmph: number | null; heading: number | null; recordedAt: string; isLive: boolean } | null;
  /** Set on a ride another driver passed to this one for today. */
  from: { name: string; reason: string } | null;
}

/** What a signed-in driver sees on their home: the vehicles they drive today, and the trip they are running (if any). */
export interface MyTrip {
  isDriver: boolean;
  /** Why a driver has no vehicle to start, in words. */
  message: string | null;
  vehicles: TripVehicle[];
  givenAway: { vehicleId: string; number: string; toName: string; reason: string }[];
  drivers: { id: string; name: string }[];
  running: { vehicleId: string; startedAt: string; paused: { since: string; reason: string } | null } | null;
}

/** The bus a teacher or a staff member rides (GET /staff/teachers/:id/bus, /staff/members/:id/bus). */
export interface PersonBus {
  routeId: string;
  routeName: string;
  vehicle: string | null;
}

/** Whose bus it is: a Teacher record or a StaffMember record. */
export type PersonBusKind = "teacher" | "staff";

/**
 * The bus of whoever is signed in (GET /transport/my-bus): the route with its stops, the bus, who drives it today and where it is while it is
 * live. The same shape a parent gets for their child, with no boarding stop.
 */
export interface MyBus {
  assigned: boolean;
  route?: {
    name: string;
    from: string | null;
    to: string | null;
    morningStart: string | null;
    afternoonStart: string | null;
    stops: { name: string; pickupTime: string | null; dropTime: string | null }[];
  };
  vehicle?: { number: string; registrationNumber: string } | null;
  driver?: { name: string; mobile: string } | null;
  attendant?: { name: string; mobile: string } | null;
  tracking?: {
    enabled: boolean;
    live: { lat: number; lng: number; speedKmph: number | null; heading: number | null; recordedAt: string; ageSeconds: number } | null;
    lastSeenSeconds: number | null;
    paused: { reason: string } | null;
  };
}
