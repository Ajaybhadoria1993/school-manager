import { z } from "zod";
import {
  FEE_GROUPS,
  MAX_AMOUNT,
  MAX_AT_ONCE,
  MAX_CLASSES_AT_ONCE,
  MAX_INSTALMENTS,
  MAX_ITEMS,
  MAX_NAME,
  MAX_NOTE,
  MAX_OWN_LINES,
  MAX_REFERENCE,
  MAX_REMINDER_DAYS,
  MAX_SECTION_NAME,
  MAX_SECTIONS,
  MAX_UPLOAD_ROWS,
  PAYMENT_MODES,
  PLAN_TYPES,
  SECTION_KINDS,
  STUDENT_TYPES,
  type PaymentMode,
} from "../constants";

const OBJECT_ID = /^[a-f\d]{24}$/i;
const objectId = z.string().regex(OBJECT_ID, "Invalid id");

export const classParamsSchema = z.object({ classId: objectId });
export const itemParamsSchema = z.object({ classId: objectId, itemId: objectId });

const twoDecimals = (v: number) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;
const realDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00.000Z`)) && new Date(`${v}T00:00:00.000Z`).toISOString().slice(0, 10) === v;

/** A day written "2026-04-10"; `missing` is what is said when there is none. */
const day = (missing: string) => z.string({ required_error: missing, invalid_type_error: missing }).min(1, missing).refine(realDay, "Choose a real day");

/** A fee's name: trimmed, inner spaces collapsed, no angle brackets. */
const name = z
  .string({ required_error: "Enter the name of the fee", invalid_type_error: "Enter the name of the fee" })
  .trim()
  .min(1, "Enter the name of the fee")
  .max(MAX_NAME, `Keep the name under ${MAX_NAME} characters`)
  .regex(/^[^<>]*$/, "The name cannot contain < or >")
  .transform((v) => v.replace(/\s+/g, " "));

const rupeeNumber = () => z.number({ required_error: "Enter the amount", invalid_type_error: "Enter the amount" });
const TOO_MUCH = `The amount cannot be more than ${MAX_AMOUNT.toLocaleString("en-IN")}`;
const PAISE = "Use at most two decimals (paise)";

/** Rupees, up to two decimals, above zero and no more than ten lakh. */
const amount = rupeeNumber().positive("Enter an amount above 0").max(MAX_AMOUNT, TOO_MUCH).refine(twoDecimals, PAISE);
/** The same, where 0 is an answer: a fee only one kind of student pays. */
const amountOrNone = (low: string) => rupeeNumber().min(0, low).max(MAX_AMOUNT, TOO_MUCH).refine(twoDecimals, PAISE);

const yesNo = z.boolean({ invalid_type_error: "Say yes or no" }).optional();

const feeItemShape = z
  .object({
    name,
    group: z.enum(FEE_GROUPS, { errorMap: () => ({ message: "Choose where the fee belongs" }) }),
    /** What a new student pays. */
    amount: amountOrNone("Enter an amount above 0"),
    /** What an old student pays; unsaid = the same, and nothing at admission. */
    oldAmount: amountOrNone("Enter 0 or more").optional(),
    dueDate: z.string({ invalid_type_error: "Choose the due date" }).nullish(),
    optional: yesNo,
    refundable: yesNo,
    /** The section of the page it goes in; none = the section of its group (or where it already is). */
    sectionId: z.string({ invalid_type_error: "Choose a section" }).max(40, "Choose a section").optional(),
  })
  .superRefine((item, ctx) => {
    const say = (path: string, message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
    if (item.group === "separate") {
      if (!item.dueDate) say("dueDate", "Choose the due date");
      else if (!realDay(item.dueDate)) say("dueDate", "Choose a real day");
    } else if (item.dueDate) say("dueDate", "Only a separate fee has its own due date");
    if (item.optional && item.group !== "separate") say("optional", "Only a separate fee can be left to the parent");
    if (item.refundable && item.group !== "admission") say("refundable", "Only a fee paid at admission can be given back");
  })
  .transform((item) => ({ ...item, dueDate: item.dueDate || null, optional: item.optional ?? false, refundable: item.refundable ?? false }));
/**
 * A fee somebody pays: 0 for a new student needs an old student's amount. Looked at before the rest is read, so it is said together with
 * every other message (a rule on the whole object is not reached when one box is wrong).
 */
export const feeItemSchema = z.preprocess((raw, ctx) => {
  const fee = raw as { amount?: unknown; oldAmount?: unknown } | null | undefined;
  if (fee?.amount === 0 && !(typeof fee.oldAmount === "number" && fee.oldAmount > 0)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["amount"], message: "Enter an amount above 0" });
  return raw;
}, feeItemShape);
export type FeeItemInput = z.output<typeof feeItemSchema>;

export const planSchema = z.object({
  type: z.enum(PLAN_TYPES, { errorMap: () => ({ message: "Choose how it is paid" }) }),
  instalments: z
    .array(z.object({ dueDate: day("Choose the due date"), amount }), { required_error: "Add at least one instalment", invalid_type_error: "Add at least one instalment" })
    .min(1, "Add at least one instalment")
    .max(MAX_INSTALMENTS, `Up to ${MAX_INSTALMENTS} instalments`)
    .superRefine((rows, ctx) => {
      const seen = new Set<string>();
      rows.forEach((row, i) => {
        if (seen.has(row.dueDate)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [i, "dueDate"], message: "Each instalment needs its own date" });
        seen.add(row.dueDate);
      });
    }),
}).superRefine((plan, ctx) => {
  // Any time in the session: the whole yearly fee as one amount; the server writes its day (the session's last).
  if (plan.type === "anytime" && plan.instalments.length !== 1) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["instalments"], message: ANYTIME_ONE });
});
export type PlanInput = z.output<typeof planSchema>;
export const ANYTIME_ONE = "Any time in the session takes the whole yearly fee as one amount";

export const fullPaySchema = z.object({
  percent: z
    .number({ required_error: "Enter the percentage", invalid_type_error: "Enter the percentage" })
    .positive("Enter a percentage above 0")
    .max(100, "A percentage cannot be more than 100")
    .refine(twoDecimals, "Use at most two decimals"),
  lastDay: day("Choose the last day"),
  /** The yearly fees it takes off; none = every yearly fee. */
  itemIds: z
    .array(objectId, { invalid_type_error: "Choose the fees it takes off" })
    .max(MAX_ITEMS, "Choose the fees it takes off")
    .default([])
    .transform((ids) => [...new Set(ids)]),
});
export type FullPayInput = z.output<typeof fullPaySchema>;

export const copySchema = z.object({
  toClassIds: z
    .array(objectId, { required_error: "Choose at least one class", invalid_type_error: "Choose the classes" })
    .min(1, "Choose at least one class")
    .max(MAX_CLASSES_AT_ONCE, `Choose up to ${MAX_CLASSES_AT_ONCE} classes at a time`)
    .transform((ids) => [...new Set(ids)]),
});
export type CopyInput = z.output<typeof copySchema>;

const NO_FEE_SECTION = "Keep at least one section for fees";
const sectionName = z
  .string({ required_error: "Enter the name of the section", invalid_type_error: "Enter the name of the section" })
  .trim()
  .min(1, "Enter the name of the section")
  .max(MAX_SECTION_NAME, `Keep the name under ${MAX_SECTION_NAME} characters`)
  .regex(/^[^<>]*$/, "The name cannot contain < or >")
  .transform((v) => v.replace(/\s+/g, " "));

export const sectionsSchema = z.object({
  sections: z
    .array(z.object({ id: z.string().max(40).optional(), name: sectionName, kind: z.enum(SECTION_KINDS, { errorMap: () => ({ message: "Choose how its fees are paid" }) }) }), {
      required_error: NO_FEE_SECTION,
      invalid_type_error: NO_FEE_SECTION,
    })
    .min(1, NO_FEE_SECTION)
    .max(MAX_SECTIONS, `Up to ${MAX_SECTIONS} sections`)
    .superRefine((rows, ctx) => {
      const say = (path: (string | number)[], message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });
      const names = new Set<string>();
      let plans = 0;
      rows.forEach((row, i) => {
        const key = row.name.toLowerCase();
        if (names.has(key)) say([i, "name"], "Two sections have this name");
        names.add(key);
        if (row.kind === "plan" && ++plans > 1) say([i, "kind"], "Only one section for the instalments");
      });
      if (rows.length > 0 && rows.every((row) => row.kind === "plan")) say([], NO_FEE_SECTION);
    }),
});
export type SectionsInput = z.output<typeof sectionsSchema>;

// ---- student fees --------------------------------------------------------------------------------------------------------------------------
const unique = (ids: string[]) => [...new Set(ids)];

export const studentParamsSchema = z.object({ studentId: objectId });
export const paymentParamsSchema = z.object({ studentId: objectId, paymentId: objectId });
export const lineParamsSchema = z.object({ studentId: objectId, lineId: objectId });
export const refundParamsSchema = z.object({ studentId: objectId, refundId: objectId });

export const SHOW = ["all", "due", "late", "paid", "left"] as const;
/** Only the RTE students, the BPL ones, either of the two (`any`), the hostelers, or those who only come for tuition (2027-01-01); goes with every other filter. */
export const MARKS = ["rte", "bpl", "any", "hosteler", "tuition"] as const;
export const studentListSchema = z.object({
  classId: objectId.optional(),
  show: z.enum(SHOW, { errorMap: () => ({ message: "Choose whom to show" }) }).default("all"),
  mark: z.enum(MARKS, { errorMap: () => ({ message: "Choose RTE, BPL, hosteler or tuition only" }) }).optional(),
  q: z.string().trim().max(60, "Keep the search under 60 characters").optional(),
  page: z.coerce.number().int().min(1).default(1),
  /** The whole list at once, for paper (2027-01-02): no pages, and the students even when no class, search or filter is chosen. */
  all: z.literal("1", { errorMap: () => ({ message: "all can only be 1" }) }).optional(),
});
export type StudentListQuery = z.output<typeof studentListSchema>;
export const accountQuerySchema = z.object({ yearId: objectId.optional() });

export const typeSchema = z.object({
  studentIds: z.array(objectId, { required_error: "Choose at least one student", invalid_type_error: "Choose the students" }).min(1, "Choose at least one student").max(MAX_AT_ONCE, `Choose up to ${MAX_AT_ONCE} students at a time`).transform(unique),
  type: z.enum(STUDENT_TYPES, { errorMap: () => ({ message: "Choose new or old" }) }),
});
export type TypeInput = z.output<typeof typeSchema>;

export const optionalSchema = z.object({ itemIds: z.array(objectId, { required_error: "Choose the fees", invalid_type_error: "Choose the fees" }).max(MAX_ITEMS, "Choose the fees").transform(unique) });

/** A sentence a person must write: why something is done. */
const reason = (missing: string) =>
  z
    .string({ required_error: missing, invalid_type_error: missing })
    .trim()
    .min(3, missing)
    .max(MAX_NOTE, `Keep it under ${MAX_NOTE} characters`)
    .regex(/^[^<>]*$/, "It cannot contain < or >");

export const discountSchema = z
  .object({
    mode: z.enum(["percent", "amount"], { errorMap: () => ({ message: "Choose a percentage or an amount" }) }),
    value: amount,
    /** A percent of the whole yearly fee, or of what is left of it to pay now (2026-12-07, owner). */
    on: z.enum(["total", "left"], { errorMap: () => ({ message: "Choose what the discount is taken of" }) }).default("total"),
    /**
     * The fees the concession is on (2026-12-27, owner), by the keys of the account's concession heads; for an amount, the rupees on each
     * (`value` is then their sum). Not sent: an older discount, on the yearly fee.
     */
    parts: z
      .array(z.object({ key: z.string().trim().min(1).max(200), value: amountOrNone("Enter an amount above 0").optional() }))
      .max(60)
      .optional(),
    reason: reason("Say why the concession is given"),
  })
  .superRefine((d, ctx) => {
    if (d.mode === "percent" && d.value > 100) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["value"], message: "A percentage cannot be more than 100" });
    if (d.parts && d.parts.length === 0) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["parts"], message: "Choose the fees the concession is on" });
    if (d.parts && new Set(d.parts.map((p) => p.key)).size !== d.parts.length) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["parts"], message: "A fee is chosen twice" });
    if (d.mode === "amount") d.parts?.forEach((p, i) => {
      if (!(p.value && p.value > 0)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["parts", i, "value"], message: "Enter an amount above 0" });
    });
  });
export type DiscountInput = z.output<typeof discountSchema>;

export const ownLinesSchema = z.object({
  lines: z
    .array(z.object({ id: objectId.optional(), name, dueDate: day("Choose the due date"), amount }), { required_error: "Add the fees", invalid_type_error: "Add the fees" })
    .max(MAX_OWN_LINES, `Up to ${MAX_OWN_LINES} fees`),
});
export type OwnLinesInput = z.output<typeof ownLinesSchema>;

/** Money received or given back: rupees up to a crore in one go. */
const money = z
  .number({ required_error: "Enter the amount", invalid_type_error: "Enter the amount" })
  .positive("Enter an amount above 0")
  .max(MAX_AMOUNT * 10, "That amount is too large")
  .refine(twoDecimals, "Use at most two decimals (paise)");
const paymentMode = z.enum(PAYMENT_MODES, { errorMap: () => ({ message: "Choose how it was paid" }) });
/** A short optional text: nothing typed is null. */
const optionalText = (max: number) =>
  z
    .string({ invalid_type_error: "Enter it as text" })
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .regex(/^[^<>]*$/, "It cannot contain < or >")
    .nullish()
    .transform((v) => v || null);
const moneyShape = { amount: money, paidOn: day("Choose the day it was paid"), mode: paymentMode, reference: optionalText(MAX_REFERENCE), yearId: objectId.optional() };
/** A cheque and a demand draft are known by their number. */
const needsNumber = (m: { mode: PaymentMode; reference: string | null }, ctx: z.RefinementCtx) => {
  if (m.reference) return;
  if (m.mode === "cheque") ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["reference"], message: "Enter the cheque number" });
  if (m.mode === "dd") ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["reference"], message: "Enter the demand draft number" });
};

/** One payment, as the page made it: the same key sent again (the network failed, the page tried again) gives back the same receipt. */
const paymentKey = z.string({ invalid_type_error: "Send the payment again from the page" }).regex(/^[A-Za-z0-9-]{16,64}$/, "Send the payment again from the page");
/** `advance`: the school said to keep what is over what is owed as the student's advance (2026-12-07, owner). */
export const paymentSchema = z
  .object({
    ...moneyShape,
    note: optionalText(MAX_NOTE),
    once: z.boolean().optional(),
    key: paymentKey.optional(),
    advance: z.boolean().optional(),
    /** A late fee the cashier adds to one fee with this payment (2026-12-22): the fee's line and the rupees. */
    lateFee: z.object({ lineId: objectId, amount: money }).optional(),
  })
  .superRefine(needsNumber);
export type PaymentInput = z.output<typeof paymentSchema>;

export const refundSchema = z.object({ ...moneyShape, note: reason("Say what is given back") }).superRefine(needsNumber);
export type RefundInput = z.output<typeof refundSchema>;

export const cancelSchema = z.object({ reason: reason("Say why it is cancelled") });

/** A cheque that came back unpaid, and the charge asked for it (none: nothing is added). */
export const bounceSchema = z.object({ reason: reason("Say why it came back"), charge: amountOrNone("Enter 0 or more").nullable().default(null) });
export type BounceInput = z.output<typeof bounceSchema>;

export const settleSchema = z.object({
  total: z
    .number({ required_error: "Enter the total fee", invalid_type_error: "Enter the total fee" })
    .min(0, "Enter 0 or more")
    .max(MAX_AMOUNT * 10, "That amount is too large")
    .refine(twoDecimals, "Use at most two decimals (paise)"),
  note: reason("Say why"),
  yearId: objectId.optional(),
});
export type SettleInput = z.output<typeof settleSchema>;

/**
 * The school's word on the fees that came into the session for these students: they go on, or the class's fees are asked. `was`: what had been
 * decided when the page was read ("waiting": nothing yet), so an answer given later is never taken over by an older screen.
 */
export const confirmSchema = z.object({
  studentIds: z.array(objectId, { required_error: "Choose at least one student", invalid_type_error: "Choose the students" }).min(1, "Choose at least one student").max(MAX_AT_ONCE, `Choose up to ${MAX_AT_ONCE} students at a time`).transform(unique),
  keep: z.boolean({ required_error: "Say whether their fees go on", invalid_type_error: "Say whether their fees go on" }),
  was: z.enum(["waiting", "kept", "stopped"]).default("waiting"),
});
export type ConfirmInput = z.output<typeof confirmSchema>;
export const confirmPeopleSchema = z.object({ userIds: z.array(objectId, { required_error: "Choose the people", invalid_type_error: "Choose the people" }).max(MAX_AT_ONCE, "Choose fewer people").transform(unique) });

// ---- the upload of money already paid -------------------------------------------------------------------------------------------------------
export const templateQuerySchema = z.object({ classId: objectId.optional() });

/** A cell as the file wrote it (checked row by row by the service, which says what is wrong with each). */
const cell = z.string({ invalid_type_error: "Send the rows as the file has them" }).max(300, "A cell is too long");
export const uploadSchema = z.object({
  rows: z
    .array(z.object({ row: z.number().int().min(1), admissionNumber: cell, amount: cell, paidOn: cell, mode: cell, reference: cell, note: cell }), {
      required_error: "Choose a file first",
      invalid_type_error: "Choose a file first",
    })
    .min(1, "Choose a file first")
    .max(MAX_UPLOAD_ROWS, `Up to ${MAX_UPLOAD_ROWS} rows at a time`),
});
export type UploadInput = z.output<typeof uploadSchema>;

const BAD_DAYS = `Enter 1 to ${MAX_REMINDER_DAYS} days`;
/** Days of a reminder, or null for off. */
const reminderDays = z.number({ required_error: BAD_DAYS, invalid_type_error: BAD_DAYS }).int(BAD_DAYS).min(1, BAD_DAYS).max(MAX_REMINDER_DAYS, BAD_DAYS).nullable();

export const reminderSchema = z.object({ beforeDays: reminderDays, everyDays: reminderDays });
export type ReminderInput = z.output<typeof reminderSchema>;

/** The late fine: off (null), or so much for each day, month or year late, after some days of grace, up to a most (2026-12-07, owner). */
export const lateFineSchema = z.object({
  lateFine: z
    .object({
      per: z.enum(["day", "month", "year"], { errorMap: () => ({ message: "Choose day, month or year" }) }),
      amount: amount,
      graceDays: z.number({ invalid_type_error: "Enter the days" }).int("Enter whole days").min(0, "Enter 0 or more").max(365, "At most 365 days").default(0),
      max: amountOrNone("Enter 0 or more").nullable().default(null),
    })
    // A most below one fine would charge nothing, ever.
    .refine((r) => r.max == null || r.max >= r.amount, (r) => ({ path: ["max"], message: `The most cannot be less than one fine (${"₹" + r.amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })})` }))
    .nullable(),
});
export type LateFineInput = z.output<typeof lateFineSchema>;

export const waiveSchema = z.object({ reason: reason("Say why the fine is let go") });

/** The bus fee of one student (2026-12-07, owner): so much a month for the months ticked, or one sum for the year; null: off. */
export const busSchema = z.object({
  bus: z
    .object({
      way: z.enum(["months", "year"], { errorMap: () => ({ message: "Choose each month or once for the year" }) }),
      amount,
      months: z.array(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose the months")).max(24, "Choose the months").optional(),
      dueDate: day("Choose the due date").optional(),
    })
    .superRefine((bus, ctx) => {
      if (bus.way === "months" && !(bus.months?.length)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["months"], message: "Choose at least one month" });
      if (bus.way === "year" && !bus.dueDate) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["dueDate"], message: "Choose the due date" });
    })
    .nullable(),
});
export type BusInput = z.output<typeof busSchema>;
