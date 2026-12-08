import { z } from "zod";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { EVENT_PAY_MODES, MAX_CHARGE, MAX_EVENT_DAYS, MAX_EVENT_NOTE, MAX_EVENT_TITLE, MAX_PAY_NOTE, MAX_REASON, MAX_REFERENCE, MODES_NEEDING_REFERENCE, PARTICIPATION } from "../constants";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");
export const idParamSchema = z.object({ id: objectId });
export const studentParamSchema = z.object({ id: objectId, studentId: objectId });
export const receiptParamSchema = z.object({ id: objectId, receiptId: objectId });

const NO_ANGLES = /^[^<>]*$/;
const isDay = (v: string) => {
  const at = new Date(`${v}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(at.getTime()) && at.toISOString().startsWith(v);
};
const day = (what: string) => z.string({ required_error: `Choose the ${what}`, invalid_type_error: `Choose the ${what}` }).trim().refine(isDay, `Choose the ${what}`);
const text = (what: string, max: number) =>
  z.string({ required_error: `Write the ${what}`, invalid_type_error: `The ${what} must be text` }).trim().min(1, `Write the ${what}`).max(max, `Keep the ${what} under ${max} characters`).regex(NO_ANGLES, `The ${what} cannot contain < or >`);
/** A box that may be left empty: "" and null are nothing. */
const maybe = (what: string, max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), text(what, max).nullable().optional()).transform((v) => v ?? null);

const AMOUNT = "Enter the amount in rupees";
export const DUE_AFTER_EVENT = "The pay-by day cannot be after the event";

/** An event as the Add / Change window sends it (the whole of it each time). */
export const eventSchema = z
  .object({
    title: text("name of the event", MAX_EVENT_TITLE),
    startDate: day("day"),
    /** Left out: one day. */
    endDate: day("last day").nullable().optional(),
    /** Empty: the whole school. */
    classIds: z
      .array(objectId)
      .max(200, "Too many classes")
      .default([])
      .transform((ids) => [...new Set(ids)]),
    note: maybe("details", MAX_EVENT_NOTE),
    charge: z
      .object({
        amount: z.number({ required_error: AMOUNT, invalid_type_error: AMOUNT }).int(AMOUNT).min(1, AMOUNT).max(MAX_CHARGE, `Keep the amount up to ${MAX_CHARGE.toLocaleString("en-IN")}`),
        dueDate: day("pay-by day").nullable().optional(),
      })
      .nullable()
      .default(null),
    participation: z.enum(PARTICIPATION, { errorMap: () => ({ message: "Choose who takes part" }) }).default("compulsory"),
  })
  .superRefine((v, ctx) => {
    const end = v.endDate ?? v.startDate;
    if (end < v.startDate) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["endDate"], message: "The last day cannot be before the first" });
    else if ((Date.parse(end) - Date.parse(v.startDate)) / 86_400_000 >= MAX_EVENT_DAYS) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["endDate"], message: `Up to ${MAX_EVENT_DAYS} days` });
    if (v.charge?.dueDate && v.charge.dueDate > end) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["charge", "dueDate"], message: DUE_AFTER_EVENT });
  });
export type EventInput = z.infer<typeof eventSchema>;

export const studentsQuerySchema = z.object({
  classId: objectId.optional(),
  show: z.enum(["all", "due", "paid", "joining", "not_joining", "not_asked"]).default("all"),
  q: z.string().trim().max(60).optional(),
});
export type StudentsQuery = z.infer<typeof studentsQuerySchema>;

export const NEEDS_REFERENCE_MESSAGE = "Write the cheque or transaction number";
export const paySchema = z
  .object({
    amount: z.number({ required_error: AMOUNT, invalid_type_error: AMOUNT }).int(AMOUNT).min(1, AMOUNT).max(MAX_CHARGE, "That amount is too large"),
    mode: z.enum(EVENT_PAY_MODES, { errorMap: () => ({ message: "Choose how it was paid" }) }),
    reference: maybe("number", MAX_REFERENCE),
    /** Left out: today. */
    paidOn: day("day it was paid")
      .refine((v) => v <= todayInIndia(), "The day cannot be in the future")
      .optional(),
    note: maybe("note", MAX_PAY_NOTE),
  })
  .superRefine((v, ctx) => {
    if (MODES_NEEDING_REFERENCE.includes(v.mode) && !v.reference) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["reference"], message: NEEDS_REFERENCE_MESSAGE });
  });
export type PayInput = z.infer<typeof paySchema>;

/** Yes, no, or back to not asked (null). */
export const choiceSchema = z.object({ joining: z.boolean({ invalid_type_error: "Say yes or no" }).nullable() });
export type ChoiceInput = z.infer<typeof choiceSchema>;

export const cancelSchema = z.object({ reason: text("reason", MAX_REASON) });
export type CancelInput = z.infer<typeof cancelSchema>;
