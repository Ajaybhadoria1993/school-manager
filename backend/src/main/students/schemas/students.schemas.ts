import { nameLettersMessage, PERSON_NAME } from "../../../utils/personName";
import { z } from "zod";
import { MAX_AMOUNT, MAX_REFERENCE, PAYMENT_MODES, STUDENT_TYPES } from "../../fees/constants";
import { INDIAN_STATES } from "../../tenants/constants";
import { INDIAN_MOBILE, optional, phoneNumber } from "../../../utils/formFields";
import { listedOnce } from "../../../utils/listedOnce";
import { schoolNameSchema } from "../../../utils/schoolName";
import {
  ALWAYS_ASKED_RULES,
  BLOOD_GROUPS,
  MAX_CUSTOM_STEPS,
  MAX_STEP_NAME,
  MOVABLE_FIELDS,
  MOVABLE_KEYS,
  STEP_KEY,
  STEP_NAMES,
  isStepKey,
  CATEGORIES,
  FIXED_RULES,
  CUSTOM_FIELD_TYPES,
  CUSTOM_KEY,
  DISABILITIES,
  EXPORT_COLUMNS,
  FIELD_MODES,
  MAX_CUSTOM_FIELDS,
  MAX_CUSTOM_LABEL,
  OLD_OWN_NAMES,
  MAX_CUSTOM_OPTION,
  MAX_CUSTOM_OPTIONS,
  MAX_CUSTOM_TEXT,
  MAX_PROMOTION_CHANGES,
  MAX_STATUS_BATCH,
  MAX_STATUS_REASON,
  DEFAULT_PASS_PERCENT,
  PROMOTION_OUTCOMES,
  ROLL_ORDERS,
  SHARE_WAYS,
  type CustomFieldDef,
  type CustomFieldType,
  type FieldMode,
  type SchoolNeeds,
  GENDERS,
  LOCKED_EXPORT_COLUMNS,
  MAX_EXPORT_HEADING,
  RELIGIONS,
  STUDENT_FORM_FIELDS,
  type ExportColumnKey,
  type FieldRules,
  type FormFieldKey,
  MAX_AGE,
  MAX_GUARDIANS,
  MAX_IMPORT_ROWS,
  MAX_IMPORT_ROWS_PER_REQUEST,
  MAX_DOCUMENT_LABEL,
  MAX_OWN_DOCUMENTS,
  OWN_DOCUMENT_KEY,
  STUDENT_DOCUMENTS,
  MAX_ROLL_NUMBER,
  ROLL_NUMBER_MESSAGE,
  MIN_AGE,
  MIN_GUARDIANS,
  RELATIONS,
  STUDENT_MARKS,
  type StudentMark,
} from "../constants";

const OBJECT_ID = /^[a-f\d]{24}$/i;
const objectId = z.string().regex(OBJECT_ID, "Invalid id");

export const idParamSchema = z.object({ id: objectId });

/**
 * The messages a person can see, in one place. The admission screen repeats these exact words (FrontEnd-React
 * constants/students.ts) to say what is wrong before anything is sent; the server says the same thing if it gets there anyway.
 */
export const MOBILE_MESSAGE = "Enter a 10-digit mobile number starting with 6, 7, 8 or 9";
/** "03-04-2022": a calendar day (midnight UTC) the way a school writes it. */
const dayAsWritten = (d: Date) => `${String(d.getUTCDate()).padStart(2, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${d.getUTCFullYear()}`;
/**
 * The age message says how old the student was on which day, so the person knows it is the age on the ADMISSION date (not today's) and
 * which of the two dates to fix: "The student was 1 year old on the admission date (03-04-2022); a student must be 2 to 25 years old
 * then. Fix the date of birth or the admission date".
 */
export const ageMessage = (age: number, admissionDate: Date) =>
  `The student was ${age < 1 ? "less than a year" : `${age} year${age === 1 ? "" : "s"}`} old on the admission date (${dayAsWritten(admissionDate)}); a student must be ${MIN_AGE} to ${MAX_AGE} years old then. Fix the date of birth or the admission date`;

/** "2026-10-22": today's calendar day in India, whatever the server's own time zone. */
export function todayInIndia(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** Whole years from one calendar day to another (birthday not reached yet = one year less). */
export function ageOn(dateOfBirth: Date, day: Date): number {
  const years = day.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const beforeBirthday =
    day.getUTCMonth() < dateOfBirth.getUTCMonth() ||
    (day.getUTCMonth() === dateOfBirth.getUTCMonth() && day.getUTCDate() < dateOfBirth.getUTCDate());
  return beforeBirthday ? years - 1 : years;
}

/** null when a student born on `dateOfBirth` may be admitted on `admissionDate`, else the reason. */
export function ageProblem(dateOfBirth: Date, admissionDate: Date): string | null {
  const age = ageOn(dateOfBirth, admissionDate);
  return age < MIN_AGE || age > MAX_AGE ? ageMessage(age, admissionDate) : null;
}

const NO_ANGLE_BRACKETS = /^[^<>]*$/;
/** A name has a letter in it (any script): "12345" or "- -" is a slip of the keyboard, not a name. */
const HAS_A_LETTER = /\p{L}/u;

/**
 * A name typed by a person: trimmed, inner spaces collapsed, 2 to `max` characters, no angle brackets. One message per box,
 * whichever rule it breaks first.
 */
const personName = (what: string, max: number) =>
  z
    .string({ required_error: `Enter the ${what}`, invalid_type_error: `Enter the ${what}` })
    .transform((value, ctx) => {
      const tidy = value.trim().replace(/\s+/g, " ");
      const problem = !tidy
        ? `Enter the ${what}`
        : tidy.length < 2 || tidy.length > max
          ? `The ${what} must be 2 to ${max} characters`
          : !NO_ANGLE_BRACKETS.test(tidy)
            ? `The ${what} cannot contain < or >`
            : !HAS_A_LETTER.test(tidy)
              ? `The ${what} must have at least one letter`
              : !PERSON_NAME.test(tidy)
                ? nameLettersMessage(what)
                : null;
      if (!problem) return tidy;
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: problem });
      return z.NEVER;
    });

/**
 * A student's own first or last name (2026-11-30, the owner's rule): both are needed, and neither has a shortest length: an initial of
 * one letter is fine ("R Sharma", "Priya K").
 */
const studentName = (what: string, max: number) =>
  z
    .string({ required_error: `Enter the ${what}`, invalid_type_error: `Enter the ${what}` })
    .transform((value, ctx) => {
      const tidy = value.trim().replace(/\s+/g, " ");
      const problem =
        !tidy
          ? `Enter the ${what}`
          : tidy.length > max
            ? `Keep the ${what} under ${max} characters`
            : !NO_ANGLE_BRACKETS.test(tidy)
              ? `The ${what} cannot contain < or >`
              : !HAS_A_LETTER.test(tidy)
                ? `The ${what} must have at least one letter`
                : !PERSON_NAME.test(tidy)
                  ? nameLettersMessage(what)
                  : null;
      if (!problem) return tidy;
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: problem });
      return z.NEVER;
    });

/**
 * A box of free text with a limit, as it is (not optional). `short`: a filled box shorter than `min` characters is refused with this
 * message (a street address of two letters is a mistake).
 */
const textBox = (what: string, max: number, short?: { message: string; min: number }) =>
  z.string({ required_error: short?.message ?? `Enter the ${what}`, invalid_type_error: short?.message ?? `Enter the ${what}` }).transform((value, ctx) => {
    const tidy = value.trim().replace(/\s+/g, " ");
    const problem =
      short && tidy.length < short.min
        ? short.message
        : tidy.length > max
          ? `Keep the ${what} under ${max} characters`
          : !NO_ANGLE_BRACKETS.test(tidy)
            ? `The ${what} cannot contain < or >`
            : null;
    if (!problem) return tidy;
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: problem });
    return z.NEVER;
  });

/** Free text with a limit: required (with `empty` as its message when blank or shorter than `min`) or not. */
const text = (what: string, max: number, required?: { empty: string; min: number }) =>
  required ? textBox(what, max, { message: required.empty, min: required.min }) : optional(textBox(what, max));

/** A number made of digits (spaces and dashes typed between them are dropped), matching `pattern`. */
const digits = (pattern: RegExp, message: string) =>
  z.preprocess((v) => (typeof v === "string" ? v.replace(/[\s-]/g, "") : v), z.string({ invalid_type_error: message }).regex(pattern, message));

/**
 * An Aadhaar number is 12 digits (spaces and dashes typed between them are dropped) and nothing else is checked: no rule for the first
 * digit and no check digit. A school types what is on the card, and a file of test or old data has made-up numbers; refusing them stops
 * an admission for a number nobody here can verify (only UIDAI can). One number is one student (a unique index), see `aadhaarTaken`.
 */
export const AADHAAR_LENGTH_MESSAGE = "The Aadhaar number has 12 digits";
const aadhaar = digits(/^\d{12}$/, AADHAAR_LENGTH_MESSAGE);

/**
 * A calendar day as the form sends it, "2026-04-01", turned into midnight UTC of that day (like the academic year's days). A day
 * that does not exist (2026-02-30) is refused rather than rolled over, and so is a day after today (in India).
 */
const calendarDay = (what: string, inFuture: string) =>
  z
    .string({ required_error: `Choose the ${what}`, invalid_type_error: `Choose the ${what}` })
    .transform((raw, ctx) => {
      const value = raw.trim();
      const fail = (message: string) => {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message });
        return z.NEVER;
      };
      if (!value) return fail(`Choose the ${what}`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return fail(`Choose a valid ${what}`);
      const day = new Date(`${value}T00:00:00.000Z`);
      if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== value || day.getUTCFullYear() < 1900) {
        return fail(`Choose a valid ${what}`);
      }
      if (value > todayInIndia()) return fail(inFuture);
      return day;
    });

/**
 * Where the student lives. Every part may be left empty here; which parts a school needs is its own setting (`admitSchemaFor`),
 * so a school that does not keep addresses is not made to type one. A part that is filled must be right.
 */
const address = z.object(
  {
    line1: optional(textBox("address", 200, { message: "Enter the street address", min: 3 })),
    line2: text("area or landmark", 200),
    city: optional(textBox("city", 80, { message: "Enter the city", min: 2 })),
    state: optional(z.enum(INDIAN_STATES, { message: "Choose the state" })),
    pincode: optional(z.string({ invalid_type_error: "PIN code is 6 digits" }).trim().regex(/^\d{6}$/, "PIN code is 6 digits")),
  },
  { invalid_type_error: "Enter the address" }
);

/**
 * Where the student studied before. Every box is optional, but once any is filled the school's name is needed (a TC number
 * without the school it came from means nothing). Nothing filled in is "no previous school" (null).
 */
const previousSchool = z
  .object({
    name: text("school name", 150),
    lastClass: text("class", 40),
    tcNumber: text("TC number", 40),
    tcDate: optional(calendarDay("TC date", "The TC date cannot be in the future")),
  })
  .superRefine((school, ctx) => {
    const anything = school.lastClass || school.tcNumber || school.tcDate;
    if ((!school.name && anything) || (school.name && school.name.length < 2)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["name"], message: "Enter the previous school's name" });
    }
  })
  .transform((school) =>
    school.name
      ? { name: school.name, lastClass: school.lastClass ?? null, tcNumber: school.tcNumber ?? null, tcDate: school.tcDate ?? null }
      : null
  );

/** A choice from a short list that may be left empty ("" and null both mean "not given"). */
const optionalChoice = <T extends readonly [string, ...string[]]>(values: T, message: string) =>
  z.preprocess((v) => (v === "" ? null : v), z.enum(values, { message }).nullable().optional());

/**
 * The student's records a school may keep (each decided by the school: needed, optional or not asked). The boxes as they are; the
 * admission makes each optional, a change makes each clearable (null).
 */
const recordBoxes = {
  aadhaarNumber: aadhaar,
  samagraId: digits(/^\d{8,9}$/, "Samagra ID is 8 or 9 digits"),
  apaarId: digits(/^\d{12}$/, "APAAR ID is 12 digits"),
  pen: digits(/^\d{11}$/, "PEN is 11 digits"),
  srNumber: textBox("SR / Scholar number", 30),
  // Kept in capitals (2026-12-18, code review): b-104 and B-104 are one number, whoever types it and wherever (form, file, check).
  formNumber: textBox("form number", 20).transform((v) => v.toUpperCase()),
  house: textBox("house", 40),
  religion: z.enum(RELIGIONS, { message: "Choose a religion from the list" }),
  nationality: textBox("nationality", 40),
  emergencyMobile: phoneNumber(MOBILE_MESSAGE, INDIAN_MOBILE),
  disability: z.enum(DISABILITIES, { message: "Choose a disability from the list" }),
  medicalNotes: textBox("medical notes", 300),
  feeConcession: textBox("fee concession", 80),
  transportRoute: textBox("transport route", 60),
  transportStop: textBox("transport stop", 60),
};
type RecordKey = keyof typeof recordBoxes;
const RECORD_KEYS = Object.keys(recordBoxes) as RecordKey[];
const r = recordBoxes;
/** Each record on an admission: may be left empty ("" and null are "not given"). */
const recordsOptional = {
  aadhaarNumber: optional(r.aadhaarNumber),
  samagraId: optional(r.samagraId),
  apaarId: optional(r.apaarId),
  pen: optional(r.pen),
  srNumber: optional(r.srNumber),
  formNumber: optional(r.formNumber),
  house: optional(r.house),
  religion: optional(r.religion),
  nationality: optional(r.nationality),
  emergencyMobile: optional(r.emergencyMobile),
  disability: optional(r.disability),
  medicalNotes: optional(r.medicalNotes),
  feeConcession: optional(r.feeConcession),
  transportRoute: optional(r.transportRoute),
  transportStop: optional(r.transportStop),
} satisfies Record<RecordKey, z.ZodTypeAny>;
/** A box of a change: not sent = unchanged, "" or null = cleared. */
const clearable = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), schema.nullable().optional());
const recordsClearable = {
  aadhaarNumber: clearable(r.aadhaarNumber),
  samagraId: clearable(r.samagraId),
  apaarId: clearable(r.apaarId),
  pen: clearable(r.pen),
  srNumber: clearable(r.srNumber),
  formNumber: clearable(r.formNumber),
  house: clearable(r.house),
  religion: clearable(r.religion),
  nationality: clearable(r.nationality),
  emergencyMobile: clearable(r.emergencyMobile),
  disability: clearable(r.disability),
  medicalNotes: clearable(r.medicalNotes),
  feeConcession: clearable(r.feeConcession),
  transportRoute: clearable(r.transportRoute),
  transportStop: clearable(r.transportStop),
} satisfies Record<RecordKey, z.ZodTypeAny>;
const yesNo = z.boolean({ invalid_type_error: "Say yes or no" }).optional();
/**
 * The answers to the school's own fields, by their `c_` key (a change: null clears one). Only the shape is checked here; each answer is
 * checked against the school's field (`customIssues`), which only the school's settings know.
 */
const customAnswers = z
  .record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]), { invalid_type_error: "Answer your school's own fields" })
  .optional();

/** A child or relative of the school's own teacher or staff member (services/staffWard.ts); null: not. */
const staffWard = z
  .object({
    personId: z.string({ required_error: "Choose the teacher or staff member" }).regex(OBJECT_ID, "Choose the teacher or staff member"),
    kind: z.enum(["teacher", "staff"], { message: "Choose the teacher or staff member" }),
    relation: z.enum(["child", "relative"], { message: "Choose child or relative" }),
  })
  .nullable()
  .optional();

/** The student's own details: the same rules when admitting and when changing them. */
const profileShape = {
  firstName: studentName("first name", 50),
  lastName: studentName("last name", 50),
  gender: z.enum(GENDERS, { message: "Choose the gender" }),
  dateOfBirth: calendarDay("date of birth", "The date of birth cannot be in the future"),
  admissionDate: calendarDay("admission date", "The admission date cannot be in the future"),
  address: optional(address),
  bloodGroup: optionalChoice(BLOOD_GROUPS, "Choose a blood group from the list"),
  category: optionalChoice(CATEGORIES, "Choose a category from the list"),
  previousSchool: optional(previousSchool),
  staffWard,
  ...recordsOptional,
  rteSeat: yesNo,
  bpl: yesNo,
  hosteler: yesNo,
  tuitionOnly: yesNo,
};

/**
 * One guardian of the student being admitted.
 *  - A new guardian: name, relation, and the mobile number (required for the primary guardian, optional for the others).
 *  - A guardian the school already has (the screen found them by their mobile number, POST /students/guardians/lookup): their
 *    `guardianId`. Their details are left exactly as they are unless `updateDetails` is true, which saves the name, the alternate
 *    number, the email and the occupation sent here. Their mobile number is theirs and is not changed by an admission.
 * `relation` and `isPrimary` are about THIS child (one person can be the primary contact of one child and not of another).
 */
const guardianEntry = z
  .object({
    guardianId: optional(objectId),
    updateDetails: z.boolean().default(false),
    name: personName("guardian's name", 80),
    relation: z.enum(RELATIONS, { message: "Choose the relation" }),
    isPrimary: z.boolean({ invalid_type_error: "Choose the primary guardian" }).default(false),
    mobile: optional(phoneNumber(MOBILE_MESSAGE, INDIAN_MOBILE)),
    alternateMobile: optional(phoneNumber(MOBILE_MESSAGE, INDIAN_MOBILE)),
    email: optional(z.string().trim().toLowerCase().max(254, "Enter a valid email address").email("Enter a valid email address")),
    occupation: text("occupation", 60),
  })
  .superRefine((g, ctx) => {
    if (g.mobile && g.alternateMobile && g.mobile === g.alternateMobile) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["alternateMobile"], message: "The alternate number must differ from the mobile number" });
    }
  });

/** What a second father or mother is told (the admission form says the same). */
const onlyOne = (relation: "Father" | "Mother") => `A child has only one ${relation.toLowerCase()}: choose Guardian or Other for this one`;

/** A roll number: a whole number of up to 12 digits, or nothing. */
const rollNumber = z.preprocess(
  (v) => (v === "" ? null : v),
  z
    .number({ invalid_type_error: ROLL_NUMBER_MESSAGE })
    .int(ROLL_NUMBER_MESSAGE)
    .min(1, ROLL_NUMBER_MESSAGE)
    .max(MAX_ROLL_NUMBER, ROLL_NUMBER_MESSAGE)
    .nullable()
    .optional()
);

const classId = z.string({ required_error: "Choose the class", invalid_type_error: "Choose the class" }).regex(OBJECT_ID, "Choose the class");
/** "" or null: no section (only allowed for a class that has none this year; the service checks that). */
const sectionId = z.preprocess((v) => (v === "" ? null : v), objectId.nullable().optional());

/** The new seats of a full section or class: a whole number (a section has up to 200, a class up to 2000; the service checks which). */
const raiseSeatsTo = z
  .number({ invalid_type_error: "Seats must be a number" })
  .int("Seats must be a whole number")
  .min(1, "Seats must be at least 1")
  .max(2000, "Seats cannot be more than 2000");

/**
 * One admission: the student, their guardians (1 to 4, exactly one primary) and their place in the current academic year. The
 * class and section rules that need the database (the section belongs to that class and year, a seat is free...) are checked by
 * the service; everything that can be checked from the request alone is checked here, so the person gets every message at once.
 */
const admitShape = {
    ...profileShape,
    // Today when not given (a school usually admits on the day).
    admissionDate: optional(profileShape.admissionDate),
    classId,
    sectionId,
    rollNumber,
    // A new student unless the school says they were already in the school (the fees differ).
    studentType: z.enum(STUDENT_TYPES, { errorMap: () => ({ message: "Choose new or old" }) }).optional(),
    custom: customAnswers,
    guardians: z
      .array(guardianEntry, { required_error: "Add at least one guardian", invalid_type_error: "Add at least one guardian" })
      .min(MIN_GUARDIANS, "Add at least one guardian")
      .max(MAX_GUARDIANS, `A student can have at most ${MAX_GUARDIANS} guardians`),
    /** What the child is to the children their (already known) parent has here. */
    familyRelation: text("relation", 40),
    /** The person saw that the section is full and wants the student in it anyway. */
    allowOverCapacity: z.boolean().default(false),
    /**
     * The person saw that the section (or the class, when it has no sections) is full and says: raise its seats to this number and put
     * the student in. It must leave room for the student; the server raises the seats only when it is really full.
     */
    raiseSeatsTo: raiseSeatsTo.optional(),
    /** The school bus the child takes (2026-12-15): the route, and the stop they board at when the school says it (optional), put on the child in the same request. */
    busRouteId: z.preprocess((v) => (v === "" ? null : v), objectId.nullish()),
    busStop: z.preprocess((v) => (typeof v === "string" ? v.trim() || null : v), z.string().max(100).nullish()),
    /** The person saw the possible duplicate (same name, birthday and primary mobile) and says it is a different child. */
    confirmNotDuplicate: z.boolean().default(false),
};
/**
 * 2026-12-22 (the owner: only the name is always needed): an admission needs a first name and a class. The last name, gender, birthday
 * and parents are asked or not, needed or not, as the school decides (`missingForSchool`, with the form's words); a school that is still
 * collecting its data leaves them for later and the student's page lists what is missing.
 */
const admitObject = z.object({
  ...admitShape,
  lastName: z.preprocess((v) => (typeof v === "string" && !v.trim() ? undefined : v), profileShape.lastName.optional()),
  gender: optional(profileShape.gender),
  dateOfBirth: optional(profileShape.dateOfBirth),
  guardians: z.array(guardianEntry, { invalid_type_error: "Check the parents" }).max(MAX_GUARDIANS, `A student can have at most ${MAX_GUARDIANS} guardians`).default([]),
});

/**
 * A row of a bulk upload (2026-12-17, the owner's rule: an upload is never stopped by a missing detail): the same boxes, but a student
 * needs only a first name and a class. No gender, birthday, last name or parent is asked for; what is missing is listed on the student
 * (`missingOf`) to be filled in later. A box that is given and wrong is dropped by the import with a warning (services/import.service.ts).
 */
const importObject = admitObject;

/** The rules across boxes; `lenient` (an import) lets a parent be without a mobile number and a child be without parents. */
const admitRules =
  (lenient: boolean) =>
  (input: z.infer<typeof importObject>, ctx: z.RefinementCtx) => {
    const primaries = input.guardians.filter((g) => g.isPrimary).length;
    if (primaries === 0 && !lenient && input.guardians.length > 0) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["guardians"], message: "Choose one primary guardian" });
    if (primaries > 1) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["guardians"], message: "Only one guardian can be the primary guardian" });

    const mobiles = new Set<string>();
    const picked = new Set<string>();
    // A child has one father and one mother; any number of guardians and others (up to the limit).
    const parents = new Set<string>();
    input.guardians.forEach((g, i) => {
      if (g.relation === "Father" || g.relation === "Mother") {
        if (parents.has(g.relation)) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["guardians", i, "relation"], message: onlyOne(g.relation) });
        }
        parents.add(g.relation);
      }
      if (g.mobile) {
        if (mobiles.has(g.mobile)) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["guardians", i, "mobile"], message: "Two guardians cannot have the same mobile number" });
        }
        mobiles.add(g.mobile);
      }
      if (g.guardianId) {
        if (picked.has(g.guardianId)) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["guardians", i, "guardianId"], message: "This guardian is already added" });
        }
        picked.add(g.guardianId);
      }
    });

    if (input.dateOfBirth instanceof Date) {
      const admittedOn = input.admissionDate instanceof Date ? input.admissionDate : new Date(`${todayInIndia()}T00:00:00.000Z`);
      const problem = ageProblem(input.dateOfBirth, admittedOn);
      if (problem) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["dateOfBirth"], message: problem });
    }
  };

/** One admission: what the form and POST /students are held to. */
export const admitStudentSchema = admitObject.superRefine(admitRules(false));
/** One row of a bulk upload (see `importObject`). */
export const importStudentSchema = importObject.superRefine(admitRules(true));

const hasAChange = (value: object) => Object.values(value).some((v) => v !== undefined);
const NOTHING_TO_CHANGE = { message: "Nothing to change" };

/**
 * A change to the student's own details: only the boxes that are sent are changed. The address is one block (all of it is sent).
 * The admission number is never changed; the class and section are changed through PATCH /students/:id/enrolment.
 */
export const updateStudentSchema = z
  .object({
    firstName: profileShape.firstName.optional(),
    lastName: profileShape.lastName.optional(),
    gender: profileShape.gender.optional(),
    dateOfBirth: profileShape.dateOfBirth.optional(),
    admissionDate: profileShape.admissionDate.optional(),
    address: address.optional(),
    bloodGroup: profileShape.bloodGroup,
    category: profileShape.category,
    // null (or every box empty) clears it.
    previousSchool: previousSchool.nullable().optional(),
    staffWard,
    /** The school bus (2026-12-15): a route and the stop to put the child on it (or change it), both null to take them off the bus. */
    busRouteId: z.preprocess((v) => (v === "" ? null : v), objectId.nullish()),
    busStop: z.preprocess((v) => (typeof v === "string" ? v.trim() || null : v), z.string().max(100).nullish()),
    ...recordsClearable,
    rteSeat: yesNo,
    bpl: yesNo,
    hosteler: yesNo,
    tuitionOnly: yesNo,
    custom: customAnswers,
  })
  .refine(hasAChange, NOTHING_TO_CHANGE);

/**
 * Moving the student within the current academic year: another class and/or section, or only the roll number. When the class or
 * section changes and no roll number is sent, the old one is dropped (roll numbers are per section).
 */
export const moveStudentSchema = z
  .object({
    classId: classId.optional(),
    sectionId,
    rollNumber,
    allowOverCapacity: z.boolean().default(false),
    /** Raise the seats of the full place to this number and move the student in (see the admission). */
    raiseSeatsTo: raiseSeatsTo.optional(),
    /** Why the student is moved (optional): kept with who moved them and when. */
    reason: z
      .string()
      .trim()
      .max(MAX_STATUS_REASON, `The reason is up to ${MAX_STATUS_REASON} letters`)
      .optional()
      .transform((value) => value || null),
  })
  .refine((v) => v.classId !== undefined || v.sectionId !== undefined || v.rollNumber !== undefined, NOTHING_TO_CHANGE);

/** Changing a guardian's own details. A changed mobile number is not verified any more (it will be the login). */
export const updateGuardianSchema = z
  .object({
    /** The student whose page the change is made from: the name, email and occupation are then that child's own when the number has other children. */
    studentId: optional(objectId),
    name: personName("guardian's name", 80).optional(),
    mobile: phoneNumber(MOBILE_MESSAGE, INDIAN_MOBILE).optional(),
    alternateMobile: z.preprocess((v) => (v === "" ? null : v), phoneNumber(MOBILE_MESSAGE, INDIAN_MOBILE).nullable().optional()),
    email: z.preprocess(
      (v) => (v === "" ? null : v),
      z.string().trim().toLowerCase().max(254, "Enter a valid email address").email("Enter a valid email address").nullable().optional()
    ),
    occupation: z.preprocess((v) => (v === "" ? null : v), text("occupation", 60).nullable()),
  })
  .refine(hasAChange, NOTHING_TO_CHANGE);

/** "Is this parent already in the school?" The mobile number travels in the body, never in an address (it would end up in logs). */
export const lookupGuardianSchema = z.object({
  // A missing number is "not a mobile number" too: one message.
  mobile: z.preprocess((v) => v ?? "", phoneNumber(MOBILE_MESSAGE, INDIAN_MOBILE)),
});

/**
 * "Is this form number free?" asked while it is typed. The number travels in the body (like the parent lookup); `studentId` is the student
 * being edited, who may keep their own number. Blank is "nothing to check".
 */
export const formNumberCheckSchema = z.object({
  number: z.preprocess((v) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").toUpperCase() : v ?? ""), z.string().max(20, "Keep the form number under 20 characters")),
  studentId: objectId.optional(),
});

/** Only the RTE students, the BPL ones, the hostelers or those who only come for tuition (the lists' All students dropdown). */
const studentMark = z.enum(Object.keys(STUDENT_MARKS) as [StudentMark, ...StudentMark[]], { errorMap: () => ({ message: "Choose RTE, BPL, hosteler or tuition only" }) }).optional();

export const STUDENT_SORTS = ["class", "name", "admissionNumber", "admissionDate"] as const;

/** The student list: search, filters, sort and page, all done by the database. */
export const listStudentsQuerySchema = z.object({
  /** Part of the name, of the admission number or of the form number. */
  q: z
    .string()
    .trim()
    .max(60)
    .optional()
    .transform((value) => value || undefined),
  classId: objectId.optional(),
  /** A department's id, or `none` for the classes that are in no department: the students of the classes in it. */
  departmentId: z.union([objectId, z.literal("none")]).optional(),
  /** A section's id, or `none` for the students of a class that has no sections. */
  sectionId: z.union([objectId, z.literal("none")]).optional(),
  gender: z.enum(GENDERS).optional(),
  /** `year`: only the students admitted on a day of the shown year (the list's "New admissions" tab). */
  admitted: z.literal("year").optional(),
  mark: studentMark,
  sort: z.enum(STUDENT_SORTS).default("name"),
  dir: z.enum(["asc", "desc"]).default("asc"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

/** Who has this roll number (see RollCheckService): the number, and the class and section it is typed for. */
export const rollCheckQuerySchema = z.object({
  rollNumber: z.coerce.number({ invalid_type_error: "Enter the roll number" }).int("Enter a whole number").min(1, "Enter the roll number").max(MAX_ROLL_NUMBER, ROLL_NUMBER_MESSAGE),
  classId: objectId,
  sectionId: objectId.optional(),
  /** The student whose own box it is: they do not clash with themselves. */
  studentId: objectId.optional(),
});
export type RollCheckQuery = z.infer<typeof rollCheckQuerySchema>;

/** The classes at a glance: only the classes that match (a department, one class, part of a class name). */
export const classOverviewQuerySchema = z.object({
  departmentId: z.union([objectId, z.literal("none")]).optional(),
  classId: objectId.optional(),
  q: z
    .string()
    .trim()
    .max(40)
    .optional()
    .transform((value) => value || undefined),
});

const statusIds = z.array(objectId).min(1, "Choose at least one student").max(MAX_STATUS_BATCH, `Choose up to ${MAX_STATUS_BATCH} students at a time`);

/** The students to make inactive: a list of ids (as many as one request may carry) and, when the person says, why. */
/** What is said about the fees of a student who leaves (docs/fees.md > A student who leaves). */
const leavingShape = {
  /** The session's final fee as the school decided it. */
  finalFee: z
    .number({ invalid_type_error: "Enter the final fee" })
    .min(0, "Enter 0 or more")
    .max(MAX_AMOUNT * 10, "That amount is too large")
    .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "Use at most two decimals (paise)")
    .optional(),
  /** The last month charged, "2026-11". */
  upTo: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose the month").optional(),
  /** What was paid over the final fee is given back now. */
  refund: z
    .object({
      mode: z.enum(PAYMENT_MODES, { errorMap: () => ({ message: "Choose how it was given back" }) }),
      reference: z
        .string()
        .trim()
        .max(MAX_REFERENCE, `Keep it under ${MAX_REFERENCE} characters`)
        .nullish()
        .transform((value) => value || null),
    })
    .superRefine((r, ctx) => {
      if (!r.reference && (r.mode === "cheque" || r.mode === "dd")) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["reference"], message: r.mode === "cheque" ? "Enter the cheque number" : "Enter the demand draft number" });
    })
    .optional(),
  /** Why they may leave with fees due (the school admin only). */
  duesReason: z.string().trim().min(3, "Say why they leave with fees due").max(MAX_STATUS_REASON, `The reason is up to ${MAX_STATUS_REASON} letters`).optional(),
};
export const leavingQuerySchema = z.object({ upTo: leavingShape.upTo });

export const deactivateStudentsSchema = z
  .object({
    ids: statusIds,
    reason: z
      .string()
      .trim()
      .max(MAX_STATUS_REASON, `The reason is up to ${MAX_STATUS_REASON} letters`)
      .optional()
      .transform((value) => value || null),
    ...leavingShape,
  })
  .superRefine((input, ctx) => {
    if (input.finalFee !== undefined && input.ids.length > 1) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["finalFee"], message: "Set the final fee for one student at a time" });
  });

/**
 * A student leaving for another school: its name (the only thing needed) and, when the school has them, the transfer certificate's number
 * and day (not in the future) and a remark. The student becomes inactive with these kept; nothing is deleted.
 */
export const transferOutSchema = z.object({
  schoolName: schoolNameSchema("Enter the name of the new school"),
  tcNumber: z
    .string()
    .trim()
    .max(40, "The TC number is up to 40 letters")
    .optional()
    .transform((value) => value || null),
  tcDate: z
    .preprocess((v) => (v === "" ? undefined : v), calendarDay("date of the transfer certificate", "The transfer certificate cannot be dated in the future").optional())
    .transform((day) => (day ? day.toISOString().slice(0, 10) : null)),
  remarks: z
    .string()
    .trim()
    .max(MAX_STATUS_REASON, `The remark is up to ${MAX_STATUS_REASON} letters`)
    .optional()
    .transform((value) => value || null),
  ...leavingShape,
});

/**
 * The students to make active again: a list of ids and, for a student who has no place in the running year (they left in an earlier
 * year), the class and section to put them in.
 */
export const reactivateStudentsSchema = z.object({
  ids: statusIds,
  placement: z.object({ classId: objectId, sectionId: objectId.nullable().optional() }).optional(),
  /** Asked for a student whose parent's number another student has: how they are related, or a number of their own. */
  relations: z
    .array(z.object({ studentId: objectId, familyRelation: text("relation", 40), mobile: optional(phoneNumber(MOBILE_MESSAGE, INDIAN_MOBILE)), seen: z.boolean().optional() }))
    .max(MAX_STATUS_BATCH)
    .optional(),
  /** Asked for a student whose old roll number another student has now (409 ROLL_NUMBER_NEEDED): the new number they come back with. */
  rollNumbers: z
    .array(
      z.object({
        studentId: objectId,
        rollNumber: z.number({ invalid_type_error: ROLL_NUMBER_MESSAGE, required_error: "Enter the roll number" }).int(ROLL_NUMBER_MESSAGE).min(1, ROLL_NUMBER_MESSAGE).max(MAX_ROLL_NUMBER, ROLL_NUMBER_MESSAGE),
      })
    )
    .max(MAX_STATUS_BATCH)
    .optional(),
});

/** A promotion list for the year that waits: which one. */
/** Without a year the next one is made (or found) by itself. */
export const startPromotionSchema = z.object({ toAcademicYearId: objectId.optional() });
export const promotionQuerySchema = z.object({ toAcademicYearId: objectId });

const percent = z.number({ message: "Enter a percent from 0 to 100" }).min(0, "Enter a percent from 0 to 100").max(100, "Enter a percent from 0 to 100");

/** The list as it was on the screen (its `version`): what somebody else changed since is not sent, or approved, unseen. */
const seenShape = { version: z.number().int().min(0).optional() };

/** How results are read: which exam (null: only the percents typed by hand), and what a pass needs. */
const resultRuleShape = {
  examId: objectId.nullable(),
  passPercent: z.number().int().min(1, "The pass percent is from 1 to 100").max(100, "The pass percent is from 1 to 100").default(DEFAULT_PASS_PERCENT),
  // Up to this class nobody is made to stay by a result (null: the pass percent counts in every class; left out: as it was).
  noStayUpTo: objectId.nullable().optional(),
};
/** For a draft list; `all` decides again about the students a person had decided about. A subject under `passPercent` is a fail. */
export const checkResultsSchema = z.object({ ...resultRuleShape, all: z.boolean().optional() });
/** Last year's result, read once the new year runs, with the percents typed on the page (null takes one away): they go before the exam. */
export const lateResultsSchema = z.object({
  ...resultRuleShape,
  percents: z
    .array(z.object({ studentId: objectId, percent: percent.nullable() }))
    .max(MAX_PROMOTION_CHANGES, `Enter up to ${MAX_PROMOTION_CHANGES} percentages at a time`)
    .superRefine(listedOnce)
    .optional(),
});

/** How the students who go to a class are put in its sections of the next year. */
export const shareSectionsSchema = z.object({ classId: objectId, by: z.enum(SHARE_WAYS, { message: "Choose how to arrange the students in sections" }) });

export const submitPromotionSchema = z.object(seenShape).default({});

/** They passed the last class and leave the school: said in so many words, so nobody is sent away because a class above was closed since. */
const passedOutShape = { passedOut: z.boolean().optional(), duesReason: leavingShape.duesReason };

/** The result of a student who was waiting for it. */
export const resolveResultSchema = z.object({
  passed: z.boolean({ message: "Say whether they passed" }),
  percent: percent.nullable().optional(),
  // Where the next class has to be chosen (Class 10 to Class 11 Science, Commerce...), or another stream than the one suggested.
  classId: objectId.optional(),
  ...passedOutShape,
});

/** Everyone of one class who is still waiting, sent up together (`toClassId` where the class has to be chosen), or passed out. */
export const promoteWaitingSchema = z.object({
  classId: objectId,
  toClassId: objectId.optional(),
  // Those who failed, or were marked Stay or Leave on a list that was not approved in time, go along too.
  withHeld: z.boolean().optional(),
  ...passedOutShape,
});

/** Students who were promoted by mistake, back to last year's class. */
export const bringBackSchema = z.object({
  studentIds: z.array(objectId).min(1, "Choose at least one student").max(MAX_PROMOTION_CHANGES, `Bring back up to ${MAX_PROMOTION_CHANGES} students at a time`),
});

/** Roll numbers for the whole school, or one class, in one go. */
export const giveRollNumbersSchema = z.object({
  classId: objectId.optional(),
  order: z.enum(ROLL_ORDERS, { message: "Choose the order of the roll numbers" }),
  onlyMissing: z.boolean().default(true),
});

export const pendingResultParamSchema = z.object({ id: objectId, studentId: objectId });

/** Changes to a draft promotion list: what happens to each student named, and where (the class and section of the next year). */
export const updatePromotionSchema = z.object({
  entries: z
    .array(
      z.object({
        studentId: objectId,
        outcome: z.enum(PROMOTION_OUTCOMES, { message: "Choose promote, stay, result pending or leave" }),
        classId: objectId.optional(),
        sectionId: objectId.nullable().optional(),
        // The percent written by hand; null takes it away.
        percent: percent.nullable().optional(),
      })
    )
    .min(1, "Choose at least one student")
    .max(MAX_PROMOTION_CHANGES, `Change up to ${MAX_PROMOTION_CHANGES} students at a time`),
});

export const rejectPromotionSchema = z.object({
  note: z
    .string()
    .trim()
    .max(300, "The note is up to 300 letters")
    .optional()
    .transform((value) => value || null),
});

/** Approving a list: `duesReason` says why its students who leave may go with fees due (asked for only when somebody owes). */
export const approvePromotionSchema = z.object({ duesReason: leavingShape.duesReason, ...seenShape });

/** The inactive students' list: a search (part of the name or of the admission number) and a page. */
export const listInactiveQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .max(60)
    .optional()
    .transform((value) => value || undefined),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

/** The admission number a school brings with a student it already has: letters, digits and / - . _ (kept upper-case), up to 30. */
export const ADMISSION_NUMBER_MESSAGE = "Use letters, digits and / - . _ in the admission number (up to 30)";
export const importAdmissionNumberSchema = z.preprocess(
  (v) => (typeof v === "string" ? v.trim().toUpperCase().replace(/\s+/g, " ") : v),
  z.string({ invalid_type_error: ADMISSION_NUMBER_MESSAGE }).regex(/^[A-Z0-9][A-Z0-9 /._-]{0,29}$/, ADMISSION_NUMBER_MESSAGE)
);

/**
 * A bulk import, in parts: each row is one admission (the same body as POST /students, checked by the same schema, row by row, so a
 * mistake in one row is reported on that row and never refuses the others), with the row's number in the file and, optionally, the
 * admission number the school already gave the student. `dryRun` checks everything and saves nothing.
 */
export const importStudentsSchema = z.object({
  dryRun: z.boolean({ required_error: "Say whether this is a check or the import", invalid_type_error: "Say whether this is a check or the import" }),
  allowOverCapacity: z.boolean().default(false),
  rows: z
    .array(
      z.object({
        row: z.number({ invalid_type_error: "A row number" }).int().min(1).max(1_000_000),
        admissionNumber: z.unknown().optional(),
        student: z.record(z.unknown(), { required_error: "The student's details", invalid_type_error: "The student's details" }),
      }),
      { required_error: "Add at least one row", invalid_type_error: "Add at least one row" }
    )
    .min(1, "Add at least one row")
    .max(MAX_IMPORT_ROWS_PER_REQUEST, `Send up to ${MAX_IMPORT_ROWS_PER_REQUEST} rows at a time`),
});

/** A calendar day as "2016-05-14" (a real day, not "2016-02-31"). */
const dayText = (what: string) =>
  z
    .string({ required_error: `Enter the ${what}`, invalid_type_error: `Enter the ${what}` })
    // One check for the pattern and the day, so a box has one message ("2016-13-45" matches the pattern and is no day).
    .refine((v) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
      const parsed = new Date(`${v}T00:00:00.000Z`);
      return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === v;
    }, `Write the ${what} as a real day, YYYY-MM-DD`);

/**
 * "Is this student of the file already in the school?", asked once for a whole file before anything is uploaded: for each row only what
 * tells one child from another (the name, the birthday, the parent's mobile, the school's own number, the Aadhaar number). The details
 * that are not checked here (the mobile, the number, the Aadhaar) may be missing or wrong: a row that cannot be matched on them is
 * matched on what it has, and the row's own mistakes are for the import to say.
 */
export const matchImportSchema = z.object({
  rows: z
    .array(
      z.object({
        row: z.number({ invalid_type_error: "A row number" }).int().min(1).max(1_000_000),
        firstName: z.string({ required_error: "Enter the first name", invalid_type_error: "Enter the first name" }).trim().min(1, "Enter the first name").max(100),
        lastName: z.string({ invalid_type_error: "Enter the last name" }).trim().max(100).default(""),
        /** A row with no birthday is matched on its name and its father's name. */
        dateOfBirth: dayText("date of birth").optional(),
        fatherName: z.string().trim().max(150).optional(),
        mobile: z.unknown().optional(),
        admissionNumber: z.unknown().optional(),
        aadhaarNumber: z.unknown().optional(),
      }),
      { required_error: "Add at least one row", invalid_type_error: "Add at least one row" }
    )
    .min(1, "Add at least one row")
    .max(MAX_IMPORT_ROWS, `Send up to ${MAX_IMPORT_ROWS} rows at a time`),
  /** The parents' mobile numbers of the file: the answer says which of them are parents the school already has. */
  parentMobiles: z.array(z.unknown()).max(MAX_IMPORT_ROWS * 3, "Too many mobile numbers").optional(),
});

/** Which students an export holds: the list's search, class and section (every student of this year when none is given). */
export const exportStudentsQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .max(60)
    .optional()
    .transform((value) => value || undefined),
  classId: objectId.optional(),
  sectionId: z.union([objectId, z.literal("none")]).optional(),
  mark: studentMark,
});

// ---------------------------------------------------------------------------------------------------------------------------
// What a school needs (its own settings, set on Manage school > Students > Export).
// ---------------------------------------------------------------------------------------------------------------------------

type Issue = { path: (string | number)[]; message: string };
const RULE_MESSAGE = Object.fromEntries(STUDENT_FORM_FIELDS.map((f) => [f.key, f.message])) as Record<FormFieldKey, string>;
/** Each part of the address and of the previous school, and the setting that says whether the school needs it. */
const ADDRESS_PARTS = { line1: "addressLine1", line2: "addressArea", city: "addressCity", state: "addressState", pincode: "addressPincode" } as const satisfies Record<string, FormFieldKey>;
const SCHOOL_PARTS = {
  name: "previousSchoolName",
  lastClass: "previousSchoolLastClass",
  tcNumber: "previousSchoolTcNumber",
  tcDate: "previousSchoolTcDate",
} as const satisfies Record<string, FormFieldKey>;
/** The setting behind a box's path ("address.city" -> addressCity), for the import's warnings. */
export const RULE_OF_PATH: Record<string, FormFieldKey> = {
  ...Object.fromEntries(Object.entries(ADDRESS_PARTS).map(([part, key]) => [`address.${part}`, key])),
  ...Object.fromEntries(Object.entries(SCHOOL_PARTS).map(([part, key]) => [`previousSchool.${part}`, key])),
};
/** The details that are one box of the student (the address and previous-school parts, and the parents, are checked on their own). */
// The records the school decides about (the fee concession is not one since 2026-12-27: it is given in the fees, docs/fees.md "Concession").
const SINGLE_KEYS = ["lastName", "gender", "dateOfBirth", "admissionDate", "category", "bloodGroup", ...RECORD_KEYS.filter((k): k is Exclude<RecordKey, "feeConcession"> => k !== "feeConcession")] as const;
/** The bus pickup and drop (`transportRoute`, `transportStop`): needed, when the school says so, only with a school bus. */
const UNDER_BUS = new Set<string>(["transportRoute", "transportStop"]);
/** Not given: nothing, null or an empty box. (A box that was given but is wrong has its own message already.) */
const missing = (v: unknown) => v === undefined || v === null || (typeof v === "string" && v.trim() === "");

/**
 * What an admission lacks of what the school needs, box by box, in the words of the form. The admission form, POST /students
 * (`admitSchemaFor`) and a bulk upload row all refuse these.
 */
export function missingForSchool(input: AdmitStudentInput, rules: FieldRules): Issue[] {
  const issues: Issue[] = [];
  const box = input as unknown as Record<string, unknown>;
  // The bus pickup and drop are asked only with a school bus (2026-12-27, owner): never needed without one.
  const needs = (key: FormFieldKey) => rules[key] === "required" && !(UNDER_BUS.has(key) && !box.busRouteId);
  for (const key of SINGLE_KEYS) if (needs(key) && missing(box[key])) issues.push({ path: [key], message: RULE_MESSAGE[key] });
  const home = (input.address ?? {}) as Record<string, unknown>;
  for (const [part, key] of Object.entries(ADDRESS_PARTS)) {
    if (needs(key) && missing(home[part])) issues.push({ path: ["address", part], message: RULE_MESSAGE[key] });
  }
  const before = (input.previousSchool ?? {}) as Record<string, unknown>;
  for (const [part, key] of Object.entries(SCHOOL_PARTS)) {
    if (needs(key) && missing(before[part])) issues.push({ path: ["previousSchool", part], message: RULE_MESSAGE[key] });
  }
  // Read from a refused body too (withSchoolNeeds), so nothing here may assume a shape: a guardian may be anything.
  const guardians = Array.isArray(input.guardians) ? input.guardians : [];
  if (needs("guardianOccupation")) {
    // Only for a parent whose details are typed here: a parent the school has, linked as saved, is not asked again.
    guardians.forEach((g, i) => {
      if (!g || typeof g !== "object") return;
      if ((!g.guardianId || g.updateDetails) && missing(g.occupation)) issues.push({ path: ["guardians", i, "occupation"], message: RULE_MESSAGE.guardianOccupation });
    });
  }
  // The primary parent: a name (a parent at all) and the mobile number, when the school needs them.
  if (needs("guardianName") && guardians.length === 0) issues.push({ path: ["guardians", 0, "name"], message: RULE_MESSAGE.guardianName });
  if (needs("guardianMobile")) {
    const primary = guardians.find((g) => g && typeof g === "object" && g.isPrimary) ?? guardians[0];
    if (primary && typeof primary === "object" && missing(primary.mobile)) issues.push({ path: ["guardians", guardians.indexOf(primary), "mobile"], message: RULE_MESSAGE.guardianMobile });
  }
  if (needs("secondParent") && guardians.length > 0) {
    const relations = new Set(guardians.map((g) => (g && typeof g === "object" ? g.relation : undefined)));
    if (!relations.has("Father") || !relations.has("Mother")) issues.push({ path: ["guardians"], message: RULE_MESSAGE.secondParent });
  }
  return issues;
}

/** What a change would empty of what the school needs (a box that is not sent is not changed, so it is not asked for). */
function clearedForSchool(input: UpdateStudentInput, rules: FieldRules): Issue[] {
  const issues: Issue[] = [];
  const box = input as unknown as Record<string, unknown>;
  // Taking the bus off empties the pickup and drop with it.
  const needs = (key: FormFieldKey) => rules[key] === "required" && !(UNDER_BUS.has(key) && box.busRouteId === null);
  for (const key of SINGLE_KEYS) if (needs(key) && key in box && box[key] === null) issues.push({ path: [key], message: RULE_MESSAGE[key] });
  if (input.address !== undefined) {
    const home = (input.address ?? {}) as Record<string, unknown>;
    for (const [part, key] of Object.entries(ADDRESS_PARTS)) {
      if (needs(key) && missing(home[part])) issues.push({ path: ["address", part], message: RULE_MESSAGE[key] });
    }
  }
  if (input.previousSchool !== undefined) {
    const before = (input.previousSchool ?? {}) as Record<string, unknown>;
    for (const [part, key] of Object.entries(SCHOOL_PARTS)) {
      if (needs(key) && missing(before[part])) issues.push({ path: ["previousSchool", part], message: RULE_MESSAGE[key] });
    }
  }
  return issues;
}

const addIssues = (ctx: z.RefinementCtx, issues: Issue[]) => issues.forEach((i) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: i.path, message: i.message }));

/** A day as the school's own date fields keep it: "2026-04-01", a real one, 1900 to 2100. */
function isCalendarDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === value && day.getUTCFullYear() >= 1900 && day.getUTCFullYear() <= 2100;
}

/** What a needed field of the school's own says when it is missing (the form says the same). */
export const customNeedMessage = (field: CustomFieldDef) => `${field.type === "choice" || field.type === "date" ? "Choose" : "Enter"} the ${field.label}`;

/** What is wrong with one answer to a field of the school's own (given, not empty), or nothing. */
function customProblem(field: CustomFieldDef, value: unknown): string | undefined {
  switch (field.type) {
    case "text": {
      if (typeof value !== "string") return customNeedMessage(field);
      const text = value.trim().replace(/\s+/g, " ");
      if (text.length > MAX_CUSTOM_TEXT) return `Keep the ${field.label} under ${MAX_CUSTOM_TEXT} characters`;
      if (!NO_ANGLE_BRACKETS.test(text)) return `The ${field.label} cannot contain < or >`;
      return undefined;
    }
    case "number":
      // A number, as a number (the form sends one): what is kept is what is exported.
      return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 1e12 ? undefined : `Enter a number for ${field.label}`;
    case "date":
      return typeof value === "string" && isCalendarDay(value.trim()) ? undefined : `Choose a valid date for ${field.label}`;
    case "yesNo":
      return typeof value === "boolean" ? undefined : "Say yes or no";
    case "choice":
      return typeof value === "string" && field.options.includes(value.trim()) ? undefined : `Choose the ${field.label} from the list`;
  }
}

/**
 * What is wrong with the answers to the school's own fields (`custom`, by key), in the form's words. An admission (`admit`) must answer
 * every needed one; a change (`change`) cannot clear a needed one (null), like the details of the list; `format` only checks what is
 * given (a bulk upload row first, before its class says which fields it needs). A yes / no is never needed.
 */
export function customIssues(answers: unknown, fields: CustomFieldDef[], kind: "admit" | "change" | "format"): Issue[] {
  const issues: Issue[] = [];
  const given = answers && typeof answers === "object" && !Array.isArray(answers) ? (answers as Record<string, unknown>) : {};
  const byKey = new Map(fields.map((f) => [f.key, f]));
  const needed = (f: CustomFieldDef) => f.mode === "required" && f.type !== "yesNo";
  for (const [key, value] of Object.entries(given)) {
    const field = byKey.get(key);
    if (!field) {
      issues.push({ path: ["custom", key], message: "This is not one of your school's fields" });
      continue;
    }
    if (missing(value)) {
      if (kind === "change" && needed(field)) issues.push({ path: ["custom", key], message: customNeedMessage(field) });
      continue;
    }
    const problem = customProblem(field, value);
    if (problem) issues.push({ path: ["custom", key], message: problem });
  }
  if (kind === "admit") {
    for (const field of fields) if (needed(field) && missing(given[field.key])) issues.push({ path: ["custom", field.key], message: customNeedMessage(field) });
  }
  return issues;
}

/** One schema per way of keeping records (there are few), made once; a school that keeps changing its fields never grows it without end. */
function perNeeds<T extends z.ZodTypeAny>(make: (needs: SchoolNeeds) => T) {
  const made = new Map<string, T>();
  return (needs: SchoolNeeds): T => {
    const key = JSON.stringify(needs);
    let schema = made.get(key);
    if (!schema) {
      if (made.size >= 500) made.clear();
      schema = make(needs);
      made.set(key, schema);
    }
    return schema;
  };
}

/**
 * `base` and what the school needs, said together: a body with a wrong box (a missing gender) still hears what the school needs, in
 * one answer, as the form says it all at once (a refinement of `base` would not run once a box is refused). The school's needs are
 * read from the parsed body, or from the raw one when it was refused; a box that already has a message keeps only that one.
 */
function withSchoolNeeds<T extends z.ZodTypeAny>(base: T, lacks: (input: z.infer<T>) => Issue[]) {
  return z.unknown().transform((raw, ctx): z.infer<T> => {
    const parsed = base.safeParse(raw);
    const refused = parsed.success ? [] : parsed.error.issues;
    for (const issue of refused) ctx.addIssue(issue);
    const said = new Set(refused.map((i) => i.path.join(".")));
    const body = parsed.success ? parsed.data : ((raw && typeof raw === "object" ? raw : {}) as z.infer<T>);
    const school = lacks(body).filter((i) => !said.has(i.path.join(".")));
    addIssues(ctx, school);
    return parsed.success && school.length === 0 ? parsed.data : z.NEVER;
  });
}

/** An admission held to the school's needs: every needed detail (and needed field of its own) is asked for, with the form's words. */
export const admitSchemaFor = perNeeds((needs) =>
  withSchoolNeeds(admitStudentSchema, (input) => [...missingForSchool(input, needs.rules), ...customIssues(input.custom, needs.custom, "admit")])
);
/** A change held to the school's needs: a needed detail cannot be emptied. */
export const updateSchemaFor = perNeeds((needs) =>
  withSchoolNeeds(updateStudentSchema, (input) => [...clearedForSchool(input, needs.rules), ...customIssues(input.custom, needs.custom, "change")])
);
/** A guardian's change: when the school needs the occupation, it cannot be emptied. */
export const updateGuardianSchemaFor = perNeeds((needs) =>
  withSchoolNeeds(updateGuardianSchema, (input) =>
    needs.rules.guardianOccupation === "required" && input.occupation === null ? [{ path: ["occupation"], message: RULE_MESSAGE.guardianOccupation }] : []
  )
);

const EXPORT_KEYS = EXPORT_COLUMNS.map((c) => c.key) as [ExportColumnKey, ...ExportColumnKey[]];
const FORM_KEYS = new Set<string>(STUDENT_FORM_FIELDS.map((f) => f.key));
/** The names of the fields on the list (their headings and labels): a field of the school's own cannot take one of them. */
const LIST_NAMES = new Map<string, string>([
  ...EXPORT_COLUMNS.map((c) => [c.heading.toLowerCase(), c.heading] as [string, string]),
  ...STUDENT_FORM_FIELDS.map((f) => [f.label.toLowerCase(), f.label] as [string, string]),
]);
// "House" became a field of the list in 2026-12-17: a school that already had its own field of that name keeps it (its fields can still be saved), and the
// service refuses it as the name of a new one (`OLD_OWN_NAMES`).
for (const name of OLD_OWN_NAMES) LIST_NAMES.delete(name.toLowerCase());
const tidyText = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "");

/**
 * The school's own fields, the whole list as it should be (a field left out is deleted). Each entry is checked on its own, so one wrong
 * entry never hides another's message: a name (2 to 40 characters, not one of the list's, once), a kind, the choices of a list (1 to
 * 30, each once), and needed / optional / not asked (a yes / no is never needed). The service refuses a changed kind.
 */
export function customFieldListSchema(listNames: ReadonlyMap<string, string>, taken: (listed: string) => string, withClasses = false) {
  return z
  .array(z.object({ key: z.unknown(), label: z.unknown(), type: z.unknown(), options: z.unknown().optional(), mode: z.unknown(), classNumbers: z.unknown().optional() }), {
    invalid_type_error: "Choose your school's own fields",
  })
  .max(MAX_CUSTOM_FIELDS, `Up to ${MAX_CUSTOM_FIELDS} fields of your own`)
  .superRefine((fields, ctx) => {
    const say = (path: (string | number)[], message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });
    const keys = new Set<string>();
    const labels = new Set<string>();
    fields.forEach((f, i) => {
      if (typeof f.key !== "string" || !CUSTOM_KEY.test(f.key) || keys.has(f.key)) say([i, "key"], "This field cannot be saved: add it again");
      else keys.add(f.key);
      const label = tidyText(f.label);
      if (label.length < 2 || label.length > MAX_CUSTOM_LABEL) say([i, "label"], `The name is 2 to ${MAX_CUSTOM_LABEL} characters`);
      else if (!NO_ANGLE_BRACKETS.test(label)) say([i, "label"], "The name cannot contain < or >");
      else if (listNames.has(label.toLowerCase())) say([i, "label"], taken(listNames.get(label.toLowerCase())!));
      else if (labels.has(label.toLowerCase())) say([i, "label"], "Two fields cannot have the same name");
      labels.add(label.toLowerCase());
      if (!(CUSTOM_FIELD_TYPES as readonly unknown[]).includes(f.type)) say([i, "type"], "Choose what kind of answer it takes");
      if (f.type === "choice") {
        const options = Array.isArray(f.options) ? f.options.map(tidyText) : [];
        const seen = new Set(options.map((o) => o.toLowerCase()));
        if (options.length === 0 || options.some((o) => !o)) say([i, "options"], "Add the choices, one per line");
        else if (options.length > MAX_CUSTOM_OPTIONS) say([i, "options"], `Up to ${MAX_CUSTOM_OPTIONS} choices`);
        else if (options.some((o) => o.length > MAX_CUSTOM_OPTION || !NO_ANGLE_BRACKETS.test(o))) say([i, "options"], `A choice is up to ${MAX_CUSTOM_OPTION} characters, without < or >`);
        else if (seen.size !== options.length) say([i, "options"], "Two choices cannot be the same");
      }
      if (!(FIELD_MODES as readonly unknown[]).includes(f.mode)) say([i, "mode"], "Choose needed, optional or not asked");
      else if (f.type === "yesNo" && f.mode === "required") say([i, "mode"], "A yes / no detail is a tick: it cannot be needed");
      // The classes it is for (students' fields only): numbers from 1 to 12; none means every class.
      if (withClasses && f.classNumbers !== undefined && f.classNumbers !== null && !isClassNumbers(f.classNumbers)) say([i, "classNumbers"], "Choose classes from 1 to 12");
    });
  })
  .transform((fields): CustomFieldDef[] =>
    fields.map((f) => ({
      key: f.key as string,
      label: tidyText(f.label),
      type: f.type as CustomFieldType,
      options: f.type === "choice" && Array.isArray(f.options) ? f.options.map(tidyText) : [],
      mode: f.mode as FieldMode,
      // Each class once, in order; a field for every class keeps no list.
      ...(withClasses && isClassNumbers(f.classNumbers) && f.classNumbers.length > 0 ? { classNumbers: [...new Set(f.classNumbers)].sort((a, b) => a - b) } : {}),
    }))
  );
}
const isClassNumbers = (value: unknown): value is number[] => Array.isArray(value) && value.every((n) => Number.isInteger(n) && n >= 1 && n <= 12);
/** The students' own fields: a name may not be one of the list's. */
const customFieldsSchema = customFieldListSchema(LIST_NAMES, (listed) => `There is already a field called ${listed}: switch it on in the list`, true);
const YES_NO_KEYS = new Set<string>(STUDENT_FORM_FIELDS.filter((f) => "yesNo" in f && f.yesNo).map((f) => f.key));
/** "A, B and C": the columns that are in every export, as a sentence. */
const LOCKED_HEADINGS = (() => {
  const names = LOCKED_EXPORT_COLUMNS.map((k) => EXPORT_COLUMNS.find((c) => c.key === k)!.heading);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : (names[0] ?? "");
})();

/**
 * The school's way of keeping records: what the admission form needs (`fields`: a detail and needed / optional / not asked; the
 * details not sent stay as they are), the school's own fields (`customFields`, the whole list), and the export's columns
 * (`exportColumns`, in order, each with its heading; null = back to the default). Student Name and Class are in every export; two
 * columns cannot share a heading (a sheet read back would not know which).
 */
export const updateStudentSettingsSchema = z
  .object({
    // Every entry is checked on its own, so one wrong entry never hides another's message.
    fields: z
      .record(z.string(), z.unknown(), { invalid_type_error: "Choose the details" })
      .superRefine((fields, ctx) => {
        for (const [key, mode] of Object.entries(fields)) {
          const say = (message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [key], message });
          if (!FORM_KEYS.has(key)) say("This detail cannot be changed");
          else if (!(FIELD_MODES as readonly unknown[]).includes(mode)) say("Choose needed, optional or not asked");
          else if (YES_NO_KEYS.has(key) && mode === "required") say("A yes / no detail is a tick: it cannot be needed");
          // Nothing is fixed since 2026-12-22 (FIXED_RULES is empty); the RTE seat and the BPL family are always asked (2027-01-01).
          else if (key in FIXED_RULES && mode !== FIXED_RULES[key as keyof typeof FIXED_RULES]) say("This detail is always needed");
          else if ((ALWAYS_ASKED_RULES as readonly string[]).includes(key) && mode === "hidden") say("This detail is always asked: choose needed or optional");
        }
      })
      .transform((fields) => fields as Partial<FieldRules>)
      .optional(),
    // Every column is checked on its own (a wrong one never hides the others' messages); the headings come out tidied.
    exportColumns: z
      .array(z.object({ key: z.unknown(), heading: z.unknown() }), { invalid_type_error: "Choose the columns" })
      .min(1, "Choose at least one column")
      .max(EXPORT_COLUMNS.length + MAX_CUSTOM_FIELDS, "A column is in the export once")
      .superRefine((columns, ctx) => {
        const say = (path: (string | number)[], message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });
        const keys = new Set<string>();
        const headings = new Set<string>();
        columns.forEach((c, i) => {
          // A field of the school's own is checked by the service against the fields it has.
          if (!(EXPORT_KEYS as readonly unknown[]).includes(c.key) && !(typeof c.key === "string" && CUSTOM_KEY.test(c.key))) say([i, "key"], "Choose a column from the list");
          else if (keys.has(c.key as string)) say([i, "key"], "This column is already in the export");
          else keys.add(c.key as string);
          const heading = typeof c.heading === "string" ? c.heading.trim().replace(/\s+/g, " ") : "";
          if (!heading) say([i, "heading"], "Enter the heading");
          else if (heading.length > MAX_EXPORT_HEADING) say([i, "heading"], `Keep the heading under ${MAX_EXPORT_HEADING} characters`);
          else if (!NO_ANGLE_BRACKETS.test(heading)) say([i, "heading"], "The heading cannot contain < or >");
          else if (headings.has(heading.toLowerCase())) say([i, "heading"], "Two columns cannot have the same heading");
          headings.add(heading.toLowerCase());
        });
        if (LOCKED_EXPORT_COLUMNS.some((k) => !keys.has(k))) say([], `${LOCKED_HEADINGS} are in every export`);
      })
      .transform((columns) => columns.map((c) => ({ key: c.key as string, heading: (c.heading as string).trim().replace(/\s+/g, " ") })))
      .nullable()
      .optional(),
    customFields: customFieldsSchema.optional(),
    // The step of Add student each movable detail and each own field is asked in, in order (null = the usual places). Every entry is
    // checked on its own; a field of its own is checked by the service against the fields the school has.
    placements: z
      .array(z.object({ key: z.unknown(), step: z.unknown() }), { invalid_type_error: "Choose where the details go" })
      .min(1, "Choose where the details go")
      .max(MOVABLE_FIELDS.length + MAX_CUSTOM_FIELDS, "A detail is placed once")
      .superRefine((places, ctx) => {
        const say = (path: (string | number)[], message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });
        const seen = new Set<string>();
        places.forEach((p, i) => {
          if (typeof p.key !== "string" || !(MOVABLE_KEYS.has(p.key) || CUSTOM_KEY.test(p.key))) say([i, "key"], "This detail cannot be moved");
          else if (seen.has(p.key)) say([i, "key"], "This detail is placed once");
          else seen.add(p.key);
          if (!isStepKey(p.step)) say([i, "step"], "Choose Personal info, Academic, Parents, More details or a step of your own");
        });
      })
      .transform((places) => places.map((p) => ({ key: p.key as string, step: p.step as string })))
      .nullable()
      .optional(),
    // The steps after Parents, in order: More details (always there, under its own name) and the steps the school adds (null = More
    // details alone). A step of its own has a name that is not another step's. A detail placed in a step the school does not have is
    // refused by the service, which knows the steps.
    steps: z
      .array(z.object({ key: z.unknown(), name: z.unknown() }), { invalid_type_error: "Choose the steps" })
      .min(1, "Choose the steps")
      .max(1 + MAX_CUSTOM_STEPS, `A school can have up to ${MAX_CUSTOM_STEPS} steps of its own`)
      .superRefine((steps, ctx) => {
        const say = (path: (string | number)[], message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });
        const keys = new Set<string>();
        // The names taken, by their lower case, with the way the first one writes it.
        const taken = new Map<string, string>(Object.values(STEP_NAMES).map((n) => [n.toLowerCase(), n]));
        steps.forEach((st, i) => {
          if (st.key !== "more" && !(typeof st.key === "string" && STEP_KEY.test(st.key))) return say([i, "key"], "This step cannot be used");
          if (keys.has(st.key as string)) return say([i, "key"], "This step is listed once");
          keys.add(st.key as string);
          if (st.key === "more") return;
          const name = typeof st.name === "string" ? st.name.trim().replace(/\s+/g, " ") : "";
          if (name.length < 2 || name.length > MAX_STEP_NAME) say([i, "name"], `The name of a step is 2 to ${MAX_STEP_NAME} characters`);
          else if (!NO_ANGLE_BRACKETS.test(name)) say([i, "name"], "The name cannot contain < or >");
          else if (taken.has(name.toLowerCase())) say([i, "name"], `There is already a step called ${taken.get(name.toLowerCase())}`);
          else taken.set(name.toLowerCase(), name);
        });
      })
      .transform((steps) => steps.map((st) => ({ key: st.key as string, name: st.key === "more" ? STEP_NAMES.more : (st.name as string).trim().replace(/\s+/g, " ") })))
      .nullable()
      .optional(),
  })
  .refine(hasAChange, NOTHING_TO_CHANGE);

export type UpdateStudentSettingsInput = z.infer<typeof updateStudentSettingsSchema>;
export type AdmitStudentInput = z.infer<typeof admitStudentSchema>;
/** What the admission service takes: a form's admission, or a bulk upload's row (no gender, birthday or parent needed). */
export type AdmissionInput = z.infer<typeof importStudentSchema>;
export type ImportStudentsInput = z.infer<typeof importStudentsSchema>;
export type MatchImportInput = z.infer<typeof matchImportSchema>;
export type ExportStudentsQuery = z.infer<typeof exportStudentsQuerySchema>;
export type GuardianEntryInput = AdmitStudentInput["guardians"][number];
export type UpdateStudentInput = z.infer<typeof updateStudentSchema>;
export type MoveStudentInput = z.infer<typeof moveStudentSchema>;
export type UpdateGuardianInput = z.infer<typeof updateGuardianSchema>;

/** A parent added to a student who has none, or fewer than they should (2026-12-17: an upload may bring a student with no parent). */
/** `familyRelation`: the person said this child is related to the children the number's parent already has here, and how. */
export const addGuardianSchema = guardianEntry.and(z.object({ familyRelation: text("relation", 40) }));
export const primaryGuardianSchema = z.object({ guardianId: objectId });
export type AddGuardianInput = z.infer<typeof addGuardianSchema>;
export type LookupGuardianInput = z.infer<typeof lookupGuardianSchema>;
export type FormNumberCheckInput = z.infer<typeof formNumberCheckSchema>;
export type ListStudentsQuery = z.infer<typeof listStudentsQuerySchema>;
export type ClassOverviewQuery = z.infer<typeof classOverviewQuerySchema>;
export type DeactivateStudentsInput = z.infer<typeof deactivateStudentsSchema>;
export type TransferOutInput = z.infer<typeof transferOutSchema>;
export type ReactivateStudentsInput = z.infer<typeof reactivateStudentsSchema>;
export type StartPromotionInput = z.infer<typeof startPromotionSchema>;
export type PromotionQuery = z.infer<typeof promotionQuerySchema>;
export type UpdatePromotionInput = z.infer<typeof updatePromotionSchema>;
export type CheckResultsInput = z.infer<typeof checkResultsSchema>;
export type LateResultsInput = z.infer<typeof lateResultsSchema>;
export type ShareSectionsInput = z.infer<typeof shareSectionsSchema>;
export type SubmitPromotionInput = z.infer<typeof submitPromotionSchema>;
export type BringBackInput = z.infer<typeof bringBackSchema>;
export type GiveRollNumbersInput = z.infer<typeof giveRollNumbersSchema>;
export type ResolveResultInput = z.infer<typeof resolveResultSchema>;
export type PromoteWaitingInput = z.infer<typeof promoteWaitingSchema>;
export type RejectPromotionInput = z.infer<typeof rejectPromotionSchema>;
export type ApprovePromotionInput = z.infer<typeof approvePromotionSchema>;
export type ListInactiveQuery = z.infer<typeof listInactiveQuerySchema>;

/** One document of one student: the id and the document's key. */
export const documentKeyParamSchema = z.object({ id: objectId, key: z.string().regex(/^[A-Za-z0-9_]{2,40}$/, "Unknown document") });

/** `?side=back`: the optional back of a paper (a student's, a teacher's or a staff member's); the front when left out. */
export const fileSideQuerySchema = z.object({ side: z.enum(["front", "back"]).default("front") });
export const sideOf = (req: { validatedQuery?: unknown }): "front" | "back" => ((req.validatedQuery as { side?: "front" | "back" } | undefined)?.side ?? "front");

/** The school's list of documents: the usual ones switched on or off, and its own. */
export const documentListSchema = z.object({
  items: z
    .array(
      z.object({
        key: z.string().max(40),
        label: z.string({ required_error: "Name the document" }).trim().min(2, "Name the document").max(MAX_DOCUMENT_LABEL, `Keep the name under ${MAX_DOCUMENT_LABEL} characters`).regex(/^[^<>]*$/, "The name cannot contain < or >"),
        on: z.boolean(),
      })
    )
    .max(STUDENT_DOCUMENTS.length + MAX_OWN_DOCUMENTS, `A school can add up to ${MAX_OWN_DOCUMENTS} documents of its own`)
    .superRefine((items, ctx) => {
      const usual = new Set<string>(STUDENT_DOCUMENTS.map((d) => d.key));
      const keys = new Set<string>();
      const labels = new Set<string>(STUDENT_DOCUMENTS.map((d) => d.label.toLowerCase()));
      items.forEach((item, i) => {
        const wrong = (path: string, message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [i, path], message });
        if (keys.has(item.key)) wrong("key", "This document is listed twice");
        keys.add(item.key);
        if (usual.has(item.key)) return;
        if (!OWN_DOCUMENT_KEY.test(item.key)) wrong("key", "Unknown document");
        if (labels.has(item.label.toLowerCase())) wrong("label", `There is already a document called "${item.label}"`);
        labels.add(item.label.toLowerCase());
      });
      if (items.filter((item) => !usual.has(item.key)).length > MAX_OWN_DOCUMENTS) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: [], message: `A school can add up to ${MAX_OWN_DOCUMENTS} documents of its own` });
      }
    }),
});
export type DocumentListInput = z.infer<typeof documentListSchema>;
