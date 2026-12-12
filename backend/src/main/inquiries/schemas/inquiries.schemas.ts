import { isPersonName, nameLettersMessage } from "../../../utils/personName";
import { isRealDay as isDay } from "../../../utils/calendarDay";
import { z } from "zod";
import { INDIAN_MOBILE, optional, phoneNumber } from "../../../utils/formFields";
import { MOBILE_MESSAGE, todayInIndia } from "../../students/schemas/students.schemas";
import { INQUIRY_SOURCES, INQUIRY_STATUSES, MAX_NAME, MAX_NOTE, MAX_SHORT, PERSON_KINDS } from "../constants";

const OBJECT_ID = /^[a-f\d]{24}$/i;
const objectId = z.string().regex(OBJECT_ID, "Invalid id");
export const idParamSchema = z.object({ id: objectId });

const NO_ANGLES = /^[^<>]*$/;

const text = (what: string, max: number) =>
  z
    .string({ required_error: `Write the ${what}`, invalid_type_error: `The ${what} must be text` })
    .trim()
    .min(1, `Write the ${what}`)
    .max(max, `Keep the ${what} under ${max} characters`)
    .regex(NO_ANGLES, `The ${what} cannot contain < or >`);
/** A box the school may leave empty: "" means not written. */
const maybe = (what: string, max: number) => optional(text(what, max));
const day = (what: string) => z.string({ invalid_type_error: `Choose the ${what}` }).trim().refine(isDay, `Choose the ${what}`);

/** A person's name: letters only (utils/personName.ts). */
const named = (what: string) => text(what, MAX_NAME).refine((v) => v === "" || isPersonName(v), nameLettersMessage(what));

const base = {
  parentName: named("parent's name"),
  // A missing number says what to enter, not "Required".
  mobile: z.preprocess((v) => (v === undefined || v === null ? "" : v), phoneNumber(MOBILE_MESSAGE, INDIAN_MOBILE)),
  email: optional(z.string().trim().toLowerCase().email("Enter a valid email").max(120)),
  childName: named("child's name"),
  childDob: optional(day("date of birth").refine((v) => v < todayInIndia(), "The date of birth must be before today").refine((v) => v >= years(-25), "The child cannot be more than 25 years old")),
  childGender: optional(z.enum(["male", "female", "other"])),
  classId: optional(objectId),
  className: maybe("class", MAX_SHORT),
  session: maybe("session", 20),
  previousSchool: maybe("previous school", 120),
  source: z.enum(INQUIRY_SOURCES, { errorMap: () => ({ message: "Choose where the family heard of the school" }) }),
  notes: maybe("note", MAX_NOTE),
  nextFollowUp: optional(day("follow-up day").refine((v) => v >= todayInIndia(), "The follow-up day cannot be before today").refine((v) => v <= years(1), "The follow-up day cannot be more than a year away")),
};

export const createInquirySchema = z.object({ ...base, source: base.source.default("walk_in") });
export type CreateInquiryInput = z.infer<typeof createInquirySchema>;

/** A change: only what is sent changes. Clearing a box sends null (the follow-up day or the class can be taken away). */
/** A child inquiring is at most 25 years old; a follow-up is at most a year away (a typed 1990 or 2062 is a slip). */
const years = (n: number) => `${Number(todayInIndia().slice(0, 4)) + n}${todayInIndia().slice(4)}`;
const clearable = <T extends z.ZodTypeAny>(schema: T) => z.union([z.null(), z.literal("").transform(() => null), schema]).optional();
export const updateInquirySchema = z
  .object({
    parentName: base.parentName.optional(),
    mobile: base.mobile.optional(),
    email: clearable(z.string().trim().toLowerCase().email("Enter a valid email").max(120)),
    childName: base.childName.optional(),
    childDob: clearable(day("date of birth").refine((v) => v < todayInIndia(), "The date of birth must be before today").refine((v) => v >= years(-25), "The child cannot be more than 25 years old")),
    childGender: clearable(z.enum(["male", "female", "other"])),
    classId: clearable(objectId),
    className: clearable(text("class", MAX_SHORT)),
    session: clearable(text("session", 20)),
    previousSchool: clearable(text("previous school", 120)),
    source: base.source.optional(),
    notes: clearable(text("note", MAX_NOTE)),
    status: z.enum(INQUIRY_STATUSES).optional(),
    nextFollowUp: clearable(day("follow-up day").refine((v) => v >= todayInIndia(), "The follow-up day cannot be before today").refine((v) => v <= years(1), "The follow-up day cannot be more than a year away")),
  })
  .refine((v) => Object.keys(v).length > 0, "Nothing to change");
export type UpdateInquiryInput = z.infer<typeof updateInquirySchema>;

export const followUpSchema = z.object({
  note: text("note", MAX_NOTE),
  status: z.enum(INQUIRY_STATUSES).optional(),
  nextFollowUp: clearable(day("follow-up day").refine((v) => v >= todayInIndia(), "The follow-up day cannot be before today").refine((v) => v <= years(1), "The follow-up day cannot be more than a year away")),
});
export type FollowUpInput = z.infer<typeof followUpSchema>;

export const admittedSchema = z.object({ studentId: objectId });

/** The days they came on (2026-12-12): both or neither. */
const came = { from: day("first day").optional(), to: day("last day").optional() };
const bothDays = (v: { from?: string; to?: string }, ctx: z.RefinementCtx) => {
  if (!v.from !== !v.to) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [v.from ? "to" : "from"], message: "Choose the first and the last day" });
  else if (v.from && v.to && v.from > v.to) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["to"], message: "The last day cannot be before the first day" });
};

export const listQuerySchema = z.object({
  /** "open" is every inquiry still being worked on. */
  status: z.enum([...INQUIRY_STATUSES, "open"]).optional(),
  due: z.enum(["today", "overdue", "upcoming"]).optional(),
  ...came,
  search: z.string().trim().max(60).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
}).superRefine(bothDays);
export type ListQuery = z.infer<typeof listQuerySchema>;

/** A teacher, a staff member or anyone else who came (constants.ts PERSON_KINDS): the name and the mobile number are needed, nothing else. */
const person = {
  name: named("name"),
  mobile: base.mobile,
  email: base.email,
  wants: maybe("what they came for", MAX_SHORT),
  notes: base.notes,
};
export const createPersonSchema = z.object({
  kind: z.enum(PERSON_KINDS, { errorMap: () => ({ message: "Choose teacher, staff or other" }) }),
  ...person,
});
export type CreatePersonInput = z.infer<typeof createPersonSchema>;

export const updatePersonSchema = z
  .object({
    name: person.name.optional(),
    mobile: person.mobile.optional(),
    email: clearable(z.string().trim().toLowerCase().email("Enter a valid email").max(120)),
    wants: clearable(text("what they came for", MAX_SHORT)),
    notes: clearable(text("note", MAX_NOTE)),
  })
  .refine((v) => Object.keys(v).length > 0, "Nothing to change");
export type UpdatePersonInput = z.infer<typeof updatePersonSchema>;

export const personListSchema = z.object({
  kind: z.enum(PERSON_KINDS, { errorMap: () => ({ message: "Choose teacher, staff or other" }) }),
  ...came,
  search: z.string().trim().max(60).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
}).superRefine(bothDays);
export type PersonListQuery = z.infer<typeof personListSchema>;
