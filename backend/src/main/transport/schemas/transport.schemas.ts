import { isPersonName, nameLettersMessage } from "../../../utils/personName";
import { z } from "zod";
import { isRealDay } from "../../../utils/calendarDay";
import { CREW_ROLES, MAX_NAME, MAX_NOTES, MAX_PLACE, MAX_SEATS, MAX_STOPS, VEHICLE_TYPES, MIN_SPEED_LIMIT_KMPH, MAX_SPEED_LIMIT_KMPH, SPEED_LOG_KEEP_DAYS } from "../constants";

const OBJECT_ID = /^[a-f\d]{24}$/i;
export const objectId = z.string().regex(OBJECT_ID, "Invalid id");
export const idParamSchema = z.object({ id: objectId });

/** A name typed by a person: trimmed, inner spaces collapsed, no angle brackets. */
const label = (what: string, max = MAX_NAME) =>
  z
    .string({ required_error: `Enter the ${what}`, invalid_type_error: `Enter the ${what}` })
    .trim()
    .min(1, `Enter the ${what}`)
    .max(max, `Keep the ${what} under ${max} characters`)
    .regex(/^[^<>]*$/, `The ${what} cannot contain < or >`)
    .transform((v) => v.replace(/\s+/g, " "));

/** An optional text: empty means none. */
const note = (what: string, max: number) =>
  z
    .string({ invalid_type_error: `The ${what} must be text` })
    .trim()
    .max(max, `Keep the ${what} under ${max} characters`)
    .regex(/^[^<>]*$/, `The ${what} cannot contain < or >`)
    .nullish()
    .transform((v) => (v ? v.replace(/\s+/g, " ") : null));

/** A calendar day, "2027-03-31", a real one; empty means not given. */
export const day = (what: string) =>
  z
    .string({ invalid_type_error: `Write the ${what} as a day` })
    .trim()
    .nullish()
    .refine((v) => !v || isRealDay(v), `Write the ${what} as a real day, YYYY-MM-DD`)
    .transform((v) => v || null);

/** A time of day, "07:30", 24 hours; empty means not given. */
const time = (what: string) =>
  z
    .string({ invalid_type_error: `Write the ${what} as a time` })
    .trim()
    .nullish()
    .refine((v) => !v || /^([01]\d|2[0-3]):[0-5]\d$/.test(v), `Write the ${what} as a time, like 7:30 AM`)
    .transform((v) => v || null);

const mobile = (what: string) =>
  z
    .string({ required_error: `Enter the ${what}`, invalid_type_error: `Enter the ${what}` })
    .trim()
    .transform((v) => v.replace(/[\s-]/g, "").replace(/^(\+91|0)(?=\d{10}$)/, ""))
    .refine((v) => /^[6-9]\d{9}$/.test(v), `The ${what} is 10 digits, starting with 6, 7, 8 or 9`);

const optionalMobile = (what: string) =>
  z
    .string({ invalid_type_error: `The ${what} must be text` })
    .trim()
    .nullish()
    .transform((v) => (v ? v.replace(/[\s-]/g, "").replace(/^(\+91|0)(?=\d{10}$)/, "") : null))
    .refine((v) => v === null || /^[6-9]\d{9}$/.test(v), `The ${what} is 10 digits, starting with 6, 7, 8 or 9`);

/** An optional email: lowercase, empty means none. */
const optionalEmail = z
  .string({ invalid_type_error: "The email must be text" })
  .trim()
  .toLowerCase()
  .max(254, "Keep the email under 254 characters")
  .nullish()
  .refine((v) => !v || z.string().email().safeParse(v).success, "Enter a valid email address")
  .transform((v) => v || null);

/** The plate: letters, digits, spaces and dashes, 6 to 20 characters. */
export const PLATE_MESSAGE = "Write the number on the plate, like MP09 AB 1234 (letters and digits)";
const plate = z
  .string({ required_error: "Enter the registration number", invalid_type_error: "Enter the registration number" })
  .trim()
  .transform((v) => v.toUpperCase().replace(/\s+/g, " "))
  .refine((v) => /^[A-Z0-9][A-Z0-9 -]{4,18}[A-Z0-9]$/.test(v), PLATE_MESSAGE);

const status = z.enum(["active", "inactive", "all"]).default("active");

// ---- vehicles
export const vehicleBody = z.object({
  number: label("vehicle number (like Bus 1)"),
  registrationNumber: plate,
  type: z.enum(VEHICLE_TYPES, { errorMap: () => ({ message: "Choose the kind of vehicle" }) }).default("bus"),
  seats: z.coerce.number({ invalid_type_error: "Enter the seats" }).int("Seats is a whole number").min(1, "A vehicle has at least 1 seat").max(MAX_SEATS, `Seats are up to ${MAX_SEATS}`),
  model: note("model", MAX_NAME),
  insuranceExpiry: day("insurance end day"),
  fitnessExpiry: day("fitness end day"),
  pollutionExpiry: day("pollution (PUC) end day"),
  permitExpiry: day("permit end day"),
  notes: note("note", MAX_NOTES),
  // The vehicle's own driver; an empty box is none. The server checks it is a working driver of the school who is on no other vehicle.
  driverId: z.preprocess((v) => (v === "" ? null : v), objectId.nullish().transform((v) => v ?? null)),
  // An empty box is the usual school-bus limit (null). Not sent at all leaves the vehicle's limit as it is.
  speedLimitKmph: z
    .preprocess(
      (v) => (v === "" ? null : v),
      z.coerce
        .number({ invalid_type_error: "The speed limit is a number" })
        .int("The speed limit is a whole number")
        .min(MIN_SPEED_LIMIT_KMPH, `The speed limit is at least ${MIN_SPEED_LIMIT_KMPH} km/h`)
        .max(MAX_SPEED_LIMIT_KMPH, `The speed limit is up to ${MAX_SPEED_LIMIT_KMPH} km/h`)
        .nullable()
    )
    .optional(),
});
export const createVehicleSchema = vehicleBody;
export const updateVehicleSchema = vehicleBody.partial().extend({ isActive: z.boolean().optional() }).refine((v) => Object.keys(v).length > 0, "Nothing to change");
export const listVehiclesQuerySchema = z.object({ search: z.string().trim().max(60).optional(), status });
export type VehicleInput = z.infer<typeof createVehicleSchema>;
export type VehicleUpdate = z.infer<typeof updateVehicleSchema>;

// ---- drivers and attendants
export const crewBody = z.object({
  name: label("name").refine((v) => v === "" || isPersonName(v), nameLettersMessage("name")),
  role: z.enum(CREW_ROLES, { errorMap: () => ({ message: "Choose driver or attendant" }) }).default("driver"),
  mobile: mobile("mobile number"),
  email: optionalEmail,
  emergencyMobile: optionalMobile("alternate number"),
  licenseNumber: note("licence number", 25),
  licenseExpiry: day("licence end day"),
  address: note("address", 200),
  joiningDate: day("joining day"),
  notes: note("note", MAX_NOTES),
});
/** Said under the email box when the app login is ticked and the email is empty (the same words as Add staff). */
export const NEEDS_EMAIL_MESSAGE = "Enter the email: the login invitation is sent to it";
/**
 * `POST /transport/drivers`. `giveLogin` (2026-12-15) makes the driver a staff member (post Driver) with an app login in the same step: their
 * email is the login and the invitation goes to it, so it is then needed. Only a driver signs in.
 */
export const createCrewSchema = crewBody.extend({ giveLogin: z.boolean().optional() }).superRefine((value, ctx) => {
  if (!value.giveLogin) return;
  if (value.role !== "driver") ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["giveLogin"], message: "Only a driver gets an app login" });
  else if (!value.email) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["email"], message: NEEDS_EMAIL_MESSAGE });
});
export const updateCrewSchema = crewBody.partial().extend({ isActive: z.boolean().optional() }).refine((v) => Object.keys(v).length > 0, "Nothing to change");
export const listCrewQuerySchema = z.object({ search: z.string().trim().max(60).optional(), status, role: z.enum(["driver", "attendant", "all"]).default("all") });
export type CrewInput = z.infer<typeof createCrewSchema>;
export type CrewUpdate = z.infer<typeof updateCrewSchema>;

// ---- routes
const stop = z.object({
  name: label("stop name"),
  pickupTime: time("pick-up time"),
  dropTime: time("drop time"),
  // An empty box is no fee (null), not 0.
  fee: z.preprocess((v) => (v === "" || v === undefined ? null : v), z.coerce.number({ invalid_type_error: "The fee is a number" }).min(0, "The fee cannot be below 0").max(100000, "The fee is too large").nullable()),
});
/** A place a route starts from or ends at; an empty box is not given. */
const place = (what: string) => z.preprocess((v) => (v === "" || v === null ? undefined : v), label(what, MAX_PLACE).optional());
export const FROM_MESSAGE = "Enter the place the route starts from";
export const TO_MESSAGE = "Enter the place the route goes to";
export const VEHICLE_MESSAGE = "Choose the vehicle";
const routeFields = z.object({
  // The route's name is "<from> to <to>" (2026-12-15). A name alone is still read, for a route made before the two places were asked.
  name: z.preprocess((v) => (v === "" || v === null ? undefined : v), label("route name", 100).optional()),
  from: place("place the route starts from"),
  to: place("place the route goes to"),
  vehicleId: objectId.nullish().transform((v) => v ?? null),
  /** Given to the route's vehicle when it has none (it is the vehicle's driver, not the route's); not kept on the route. */
  driverId: objectId.nullish().transform((v) => v ?? null),
  attendantId: objectId.nullish().transform((v) => v ?? null),
  morningStart: time("morning start time"),
  afternoonStart: time("afternoon start time"),
  stops: z.array(stop).max(MAX_STOPS, `A route has up to ${MAX_STOPS} stops`).default([]),
  notes: note("note", MAX_NOTES),
});
export const createRouteSchema = routeFields.superRefine((v, ctx) => {
  if (v.name) return; // an older route, made with a name only, needed no vehicle
  if (!v.vehicleId) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["vehicleId"], message: VEHICLE_MESSAGE });
  if (!v.from) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["from"], message: FROM_MESSAGE });
  if (!v.to) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["to"], message: TO_MESSAGE });
});
export const updateRouteSchema = routeFields.partial().extend({ isActive: z.boolean().optional() }).refine((v) => Object.keys(v).length > 0, "Nothing to change");
export const listRoutesQuerySchema = z.object({ search: z.string().trim().max(60).optional(), status });
export type RouteInput = z.infer<typeof createRouteSchema>;
export type RouteUpdate = z.infer<typeof updateRouteSchema>;

// ---- the students of a route ----------------------------------------------------------------------------------------------------------
export const riderParamsSchema = z.object({ id: objectId, studentId: objectId });
export const addRiderSchema = z.object({
  studentId: objectId,
  stopName: label("stop"),
});
/** The bus of a teacher or a staff member: a route, or null to take them off the bus. */
export const personBusSchema = z.object({ routeId: z.preprocess((v) => (v === "" ? null : v), objectId.nullable()) });
export type PersonBusInput = z.output<typeof personBusSchema>;
export const searchStudentsQuerySchema = z.object({ q: z.string().trim().max(60).default("") });
export type AddRiderInput = z.output<typeof addRiderSchema>;

export const speedingQuerySchema = z.object({ days: z.coerce.number().int().min(1).max(SPEED_LOG_KEEP_DAYS).default(7) });

export const startTripSchema = z.object({ vehicleId: objectId });
export const takeBackSchema = startTripSchema;
/** Why the bus stopped: the school reads it. */
const why = label("reason", 200);
export const pauseTripSchema = z.object({ reason: why });
/** Why a ride goes to another driver is optional (an emergency has no time to explain): empty means none. */
export const handoverSchema = z.object({ vehicleId: objectId, toDriverId: objectId, reason: note("reason", 200) });
export type HandoverInput = z.output<typeof handoverSchema>;
/** `PUT /transport/vehicles/:id/driver-today`: the school puts another driver on the vehicle for today only (the vehicle's own driver again to undo it). */
export const driverTodaySchema = z.object({ driverId: objectId, reason: note("reason", 200) });
export type DriverTodayInput = z.output<typeof driverTodaySchema>;

// ---- live tracking -------------------------------------------------------------------------------------------------------------------
const optionalNumber = (what: string, min: number, max: number) =>
  z
    .number({ invalid_type_error: `The ${what} must be a number` })
    .min(min, `The ${what} is out of range`)
    .max(max, `The ${what} is out of range`)
    .nullish()
    .transform((v) => v ?? null);

/** One position sent by the driver's phone (a browser's Geolocation reading, with the speed already in km/h). */
export const pingSchema = z.object({
  lat: z.number({ required_error: "Send the latitude", invalid_type_error: "The latitude must be a number" }).min(-90, "The latitude is out of range").max(90, "The latitude is out of range"),
  lng: z.number({ required_error: "Send the longitude", invalid_type_error: "The longitude must be a number" }).min(-180, "The longitude is out of range").max(180, "The longitude is out of range"),
  speedKmph: optionalNumber("speed", 0, 300),
  heading: optionalNumber("heading", 0, 360),
  accuracy: optionalNumber("accuracy", 0, 100_000),
}).refine((p) => !(p.lat === 0 && p.lng === 0), { message: "That is not a real position (0, 0 is what a phone sends when it has no GPS yet)", path: ["lat"] });
export type PingInput = z.output<typeof pingSchema>;
