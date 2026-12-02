import { z } from "zod";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { LETTER_KINDS, MAX_LETTER_BODY, MAX_LETTER_LINE, MAX_POST, MAX_TEMPLATE_NAME, PLACEHOLDERS, placeholdersIn } from "../constants";
import { LETTER_PERSON_TYPES } from "../models/Letter";

const OBJECT_ID = /^[a-f\d]{24}$/i;
const objectId = z.string().regex(OBJECT_ID, "Invalid id");
export const idParamSchema = z.object({ id: objectId });
export const personParamSchema = z.object({ type: z.enum(LETTER_PERSON_TYPES), id: objectId });
export const templateParamSchema = z.object({ key: z.string().trim().min(1).max(40) });

const NO_ANGLES = /^[^<>]*$/;

/** "2026-02-30" is not a day. */
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);

const day = (message: string) =>
  z
    .string({ required_error: message, invalid_type_error: message })
    .trim()
    .refine(isDay, message);

/** A line the school may leave empty ("" = not written). */
const line = (what: string) =>
  z
    .string({ invalid_type_error: `The ${what} must be text` })
    .trim()
    .max(MAX_LETTER_LINE, `Keep the ${what} under ${MAX_LETTER_LINE} characters`)
    .regex(NO_ANGLES, `The ${what} cannot contain < or >`)
    .nullish()
    .transform((v) => v || null);

const body = z
  .string({ required_error: "Write the letter", invalid_type_error: "Write the letter" })
  .trim()
  .min(1, "Write the letter")
  .max(MAX_LETTER_BODY, `Keep the letter under ${MAX_LETTER_BODY} characters`)
  .regex(NO_ANGLES, "The letter cannot contain < or >");

export const createLetterSchema = z
  .object({
    kind: z.enum(LETTER_KINDS, { errorMap: () => ({ message: "Choose the kind of letter" }) }),
    post: z
      .string({ required_error: "Enter the post", invalid_type_error: "Enter the post" })
      .trim()
      .min(1, "Enter the post")
      .max(MAX_POST, `Keep the post under ${MAX_POST} characters`)
      .regex(NO_ANGLES, "The post cannot contain < or >"),
    joiningDate: day("Enter the joining date"),
    lastDay: z
      .string({ invalid_type_error: "Enter the last working day" })
      .trim()
      .nullish()
      .transform((v) => v || null),
    salary: line("salary"),
    probation: line("probation period"),
    timing: line("timing"),
    body: body.superRefine((text, ctx) => {
      const left = placeholdersIn(text);
      if (left.length > 0) ctx.addIssue({ code: "custom", message: `Fill in or remove ${left.map((w) => `{${w}}`).join(", ")}` });
    }),
  })
  .superRefine((v, ctx) => {
    if (v.kind !== "experience") return;
    const fail = (message: string) => ctx.addIssue({ code: "custom", path: ["lastDay"], message });
    if (!v.lastDay || !isDay(v.lastDay)) return fail("Enter the last working day");
    if (v.lastDay > todayInIndia()) return fail("The last working day cannot be in the future");
    if (v.lastDay < v.joiningDate) return fail("The last working day cannot be before the joining date");
  });
export type CreateLetterInput = z.output<typeof createLetterSchema>;

export const cancelLetterSchema = z.object({
  reason: z
    .string({ required_error: "Write why it is cancelled", invalid_type_error: "Write why it is cancelled" })
    .trim()
    .min(1, "Write why it is cancelled")
    .max(200, "Keep the reason under 200 characters")
    .regex(NO_ANGLES, "The reason cannot contain < or >"),
});

const templateName = z
  .string({ required_error: "Name the template", invalid_type_error: "Name the template" })
  .trim()
  .min(1, "Name the template")
  .max(MAX_TEMPLATE_NAME, `Keep the name under ${MAX_TEMPLATE_NAME} characters`)
  .regex(NO_ANGLES, "The name cannot contain < or >");

/** Which words in the text the app cannot fill for a letter of this kind, said for the person; null when all can be. */
export function unknownWords(kind: (typeof LETTER_KINDS)[number], text: string): string | null {
  const unknown = placeholdersIn(text).filter((w) => !PLACEHOLDERS[kind].includes(w));
  if (unknown.length === 0) return null;
  return `The app cannot fill ${unknown.map((w) => `{${w}}`).join(", ")}. Use: ${PLACEHOLDERS[kind].map((w) => `{${w}}`).join(", ")}`;
}

export const addTemplateSchema = z
  .object({ kind: z.enum(LETTER_KINDS, { errorMap: () => ({ message: "Choose the kind of letter" }) }), name: templateName, body })
  .superRefine((v, ctx) => {
    const problem = unknownWords(v.kind, v.body);
    if (problem) ctx.addIssue({ code: "custom", path: ["body"], message: problem });
  });
export type AddTemplateInput = z.output<typeof addTemplateSchema>;

/** The kind of a wording does not change, so its words are checked by the service, which knows the kind. */
export const changeTemplateSchema = z.object({ name: templateName, body });
export type ChangeTemplateInput = z.output<typeof changeTemplateSchema>;
