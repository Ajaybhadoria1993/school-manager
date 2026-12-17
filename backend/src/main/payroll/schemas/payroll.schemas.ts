import { atMostTwoDecimals } from "../../../utils/money";
import { isRealDay as isDay } from "../../../utils/calendarDay";
import { z } from "zod";
import { MAX_AMOUNT, MAX_LINE_NAME, MAX_LINES, MAX_NOTE, MODES_NEEDING_NUMBER, PAY_MODES, PERSON_TYPES } from "../constants";
import { optional } from "../../../utils/formFields";
import { todayInIndia } from "../../students/schemas/students.schemas";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");
const NO_ANGLES = /^[^<>]*$/;
const isMonth = (v: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

export const monthParamSchema = z.object({ month: z.string().refine(isMonth, "Choose the month") });
export const slipParamSchema = z.object({ id: objectId });
export const personParamSchema = z.object({ type: z.enum(PERSON_TYPES), id: objectId });

const lineName = z.string({ required_error: "Write the name", invalid_type_error: "Write the name" }).trim().min(1, "Write the name").max(MAX_LINE_NAME, `Keep the name under ${MAX_LINE_NAME} characters`).regex(NO_ANGLES, "The name cannot contain < or >");
const money = (what: string) =>
  z
    .number({ required_error: `Enter the ${what}`, invalid_type_error: `Enter the ${what}` })
    .min(0, `The ${what} cannot be below 0`)
    .max(MAX_AMOUNT, `The ${what} is too large`)
    .refine((v) => atMostTwoDecimals(v), "Use at most 2 decimals");
const note = optional(z.string().trim().max(MAX_NOTE, `Keep the note under ${MAX_NOTE} characters`).regex(NO_ANGLES, "The note cannot contain < or >"));

export const structureSchema = z.object({
  basic: money("basic pay"),
  allowances: z.array(z.object({ name: lineName, amount: money("amount") })).max(MAX_LINES).default([]),
  deductions: z
    .array(z.object({ name: lineName, kind: z.enum(["amount", "percent"]), value: money("value") }).refine((d) => d.kind === "amount" || d.value <= 100, { message: "A percentage cannot be above 100", path: ["value"] }))
    .max(MAX_LINES)
    .default([]),
  paidLeaves: z.number({ invalid_type_error: "Enter the paid leaves" }).int("Use whole days").min(0).max(31).default(1),
});

export const peopleQuerySchema = z.object({
  q: z.string().trim().max(60).optional(),
  type: z.enum(PERSON_TYPES).optional(),
  show: z.enum(["working", "left", "all"]).default("working"),
  month: z.string().refine(isMonth, "Choose the month").optional(),
});

/** `people`: slips also for people not on the working list (someone who left this month), or one more person by name. */
export const generateSchema = z.object({ people: z.array(z.object({ type: z.enum(PERSON_TYPES), id: objectId })).max(500).optional() });

export const editSlipSchema = z.object({
  unpaidDays: z.number({ invalid_type_error: "Enter the days" }).min(0, "Days cannot be below 0").max(31, "A month has at most 31 days").refine((v) => Math.round(v * 2) === v * 2, "Use whole or half days").nullable().optional(),
  adjustments: z.array(z.object({ name: lineName, amount: z.number({ invalid_type_error: "Enter the amount" }).min(-MAX_AMOUNT).max(MAX_AMOUNT).refine((v) => atMostTwoDecimals(v), "Use at most 2 decimals").refine((v) => v !== 0, "The amount cannot be 0") })).max(MAX_LINES).optional(),
  note,
});

const payFields = {
  paidOn: z.string({ required_error: "Choose the day" }).refine(isDay, "Choose the day").refine((v) => v <= todayInIndia(), "The date cannot be in the future"),
  mode: z.enum(PAY_MODES, { errorMap: () => ({ message: "Choose how it was paid" }) }),
  reference: optional(z.string().trim().max(40)),
};
const needsNumber = (v: { mode: (typeof PAY_MODES)[number]; reference?: string }, ctx: z.RefinementCtx) => {
  if (MODES_NEEDING_NUMBER.includes(v.mode) && !v.reference) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["reference"], message: "Write the cheque or transaction number" });
};
export const paySchema = z.object(payFields).superRefine(needsNumber);
export const payAllSchema = z.object({ ...payFields, slipIds: z.array(objectId).max(500).optional() }).superRefine(needsNumber);
export const batchParamSchema = z.object({ batch: objectId });

/** A month's salary given without a slip: to the people named (with another amount if it differs; `final` when less is all they get), or to everyone left. */
export const salaryPaymentSchema = z
  .object({
    month: z.string({ required_error: "Choose the month" }).refine(isMonth, "Choose the month"),
    ...payFields,
    people: z
      .array(z.object({ type: z.enum(PERSON_TYPES), id: objectId, amount: money("amount").refine((v) => v > 0, "Enter an amount above 0").optional(), final: z.boolean().optional() }))
      .min(1, "Choose who is paid")
      .max(500)
      .optional(),
  })
  // One person's cheque or transfer has its number; a Pay all has a different one for each, so none is asked.
  .superRefine((v, ctx) => {
    if (v.people) needsNumber(v, ctx);
  });

export const reopenSchema = z.object({ reason: z.string({ required_error: "Write the reason" }).trim().min(1, "Write the reason").max(MAX_NOTE).regex(NO_ANGLES, "The reason cannot contain < or >") });

export type SalaryPaymentInput = z.infer<typeof salaryPaymentSchema>;
export type StructureInput = z.infer<typeof structureSchema>;
export type PeopleQuery = z.infer<typeof peopleQuerySchema>;
export type GenerateInput = z.infer<typeof generateSchema>;
export type EditSlipInput = z.infer<typeof editSlipSchema>;
export type PayInput = z.infer<typeof paySchema>;
export type PayAllInput = z.infer<typeof payAllSchema>;
