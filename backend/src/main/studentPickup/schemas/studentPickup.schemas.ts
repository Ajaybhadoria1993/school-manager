import { z } from "zod";

const OBJECT_ID = /^[a-f\d]{24}$/i;
const objectId = z.string().regex(OBJECT_ID, "That is not a valid class or section.");
const calendarDay = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value && date.getUTCFullYear() >= 1900 && date.getUTCFullYear() <= 2100;
};

const filters = {
  q: z.string().trim().max(60).optional().transform((value) => value || undefined),
  classId: objectId.optional(),
  sectionId: objectId.optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
};

/** A small filtered list, with no guardian, address or other private student details. */
export const pickupStudentsQuerySchema = z.object(filters);

/** One calendar day at a time. `date` is the school's date in India. */
export const pickupRegisterQuerySchema = z.object({
  ...filters,
  date: z.string().refine(calendarDay, "Choose a valid date.").optional(),
});

export const studentPickupIdParamSchema = z.object({ id: objectId });

/** Typed by the person at the gate and printed in the register: no angle brackets (the same rule as every other name in the software). */
const NO_ANGLE_BRACKETS = [/^[^<>]*$/, "This cannot contain < or >."] as const;

export const releaseStudentSchema = z.object({
  pickedUpByName: z.string().trim().min(2, "Enter the name of the person collecting the student.").max(80, "Keep the name under 80 characters.").regex(...NO_ANGLE_BRACKETS),
  relation: z.string().trim().min(2, "Enter how this person is related to the student.").max(40, "Keep the relation under 40 characters.").regex(...NO_ANGLE_BRACKETS),
  mobile: z.preprocess((value) => (value === "" ? null : value), z.string().regex(/^[6-9]\d{9}$/, "Enter a 10-digit mobile number starting with 6, 7, 8 or 9.").nullable().optional()),
  note: z.preprocess((value) => (value === "" ? null : value), z.string().trim().max(200, "Keep the note under 200 characters.").regex(...NO_ANGLE_BRACKETS).nullable().optional()),
  /** One of the child's own parents came (2026-12-27): their saved name and relation are kept, whatever was typed. */
  guardianId: z.preprocess((value) => (value === "" ? null : value), z.string().regex(OBJECT_ID, "Choose one of the child's parents.").nullable().optional()),
  /**
   * Someone who came for this child before (2026-12-28, the owner: "jo pehle pickup lene aaye the unki details save hongi"): the earlier pickup's
   * name and relation are kept, its mobile number when none is typed, and its photo when no new one is taken.
   */
  earlierId: z.preprocess((value) => (value === "" ? null : value), z.string().regex(OBJECT_ID, "Choose one of the people who came before.").nullable().optional()),
});

/** A parent's list of their child's pickups, a page at a time. */
export const childPickupsQuerySchema = z.object({ page: z.coerce.number().int().min(1).max(1000).default(1) });
export const childPickupParamsSchema = z.object({ id: objectId, pickupId: objectId });

export type PickupStudentsQuery = z.infer<typeof pickupStudentsQuerySchema>;
export type PickupRegisterQuery = z.infer<typeof pickupRegisterQuerySchema>;
export type ReleaseStudentInput = z.infer<typeof releaseStudentSchema>;
