import { z } from "zod";
import { INDIAN_MOBILE, optional, phoneNumber } from "../../../utils/formFields";
import { MOBILE_MESSAGE, todayInIndia } from "../../students/schemas/students.schemas";
import { EXPENSE_HEADS, EXPENSE_MODES, MAX_AMOUNT, MAX_NOTE, MAX_REFERENCE, MAX_TITLE, MODES_NEEDING_REFERENCE } from "../constants";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");
export const idParamSchema = z.object({ id: objectId });
const NO_ANGLES = /^[^<>]*$/;
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);

const text = (what: string, max: number) =>
  z.string({ required_error: `Write the ${what}`, invalid_type_error: `The ${what} must be text` }).trim().min(1, `Write the ${what}`).max(max, `Keep the ${what} under ${max} characters`).regex(NO_ANGLES, `The ${what} cannot contain < or >`);
const maybe = (what: string, max: number) => optional(text(what, max));
const day = (what: string) => z.string({ required_error: `Choose the ${what}`, invalid_type_error: `Choose the ${what}` }).trim().refine(isDay, `Choose the ${what}`);

export const NEEDS_REFERENCE_MESSAGE = "Write the cheque or transaction number";

const expenseBase = z.object({
  date: day("date").refine((v) => v <= todayInIndia(), "The date cannot be in the future"),
  head: z.enum(EXPENSE_HEADS, { errorMap: () => ({ message: "Choose what it was for" }) }),
  title: text("details", MAX_TITLE),
  vendorId: optional(objectId),
  amount: z.number({ required_error: "Enter the amount", invalid_type_error: "Enter the amount" }).positive("Enter an amount above 0").max(MAX_AMOUNT, "That amount is too large").refine((v) => Math.round(v * 100) === v * 100, "Use at most 2 decimals"),
  mode: z.enum(EXPENSE_MODES, { errorMap: () => ({ message: "Choose how it was paid" }) }),
  reference: maybe("number", MAX_REFERENCE),
  billNumber: maybe("bill number", MAX_REFERENCE),
  note: maybe("note", MAX_NOTE),
});

export const createExpenseSchema = expenseBase.superRefine((v, ctx) => {
  if (MODES_NEEDING_REFERENCE.includes(v.mode) && !v.reference) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["reference"], message: NEEDS_REFERENCE_MESSAGE });
});
export const cancelSchema = z.object({ reason: text("reason", MAX_NOTE) });

export const listQuerySchema = z.object({
  from: z.string().refine(isDay, "Choose the day").optional(),
  to: z.string().refine(isDay, "Choose the day").optional(),
  head: z.enum(EXPENSE_HEADS).optional(),
  vendorId: objectId.optional(),
  mode: z.enum(EXPENSE_MODES).optional(),
  q: z.string().trim().max(60).optional(),
  show: z.enum(["valid", "cancelled", "all"]).default("valid"),
  page: z.coerce.number().int().min(1).default(1),
});

export const vendorListQuerySchema = z.object({ show: z.enum(["active", "inactive", "all"]).default("active") });

export const vendorSchema = z.object({
  name: text("vendor's name", 80),
  mobile: optional(phoneNumber(MOBILE_MESSAGE, INDIAN_MOBILE)),
  address: maybe("address", 200),
  gstin: optional(z.string().trim().toUpperCase().regex(/^[0-9A-Z]{15}$/, "Enter the 15-character GST number")),
  note: maybe("note", MAX_NOTE),
});

export type ExpenseInput = z.infer<typeof createExpenseSchema>;
export type CancelInput = z.infer<typeof cancelSchema>;
export type ListQuery = z.infer<typeof listQuerySchema>;
export type VendorInput = z.infer<typeof vendorSchema>;
