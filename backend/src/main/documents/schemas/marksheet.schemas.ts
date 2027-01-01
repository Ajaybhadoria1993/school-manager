import { z } from "zod";
import { MARKSHEET_FIELD_KEYS, MARKSHEET_FIELD_SIZES, MARKSHEET_FIELD_STYLES, MARKSHEET_LAYOUTS, MARKSHEET_LIMITS, MARKSHEET_SUMMARY_KEYS, MARKSHEET_TEXT_SIZES } from "../marksheet.constants";

const plain = /^[^<>]*$/;
const NO_BRACKETS = "This cannot contain < or >";
const word = (empty: string, max: number) => z.string({ required_error: empty, invalid_type_error: empty }).trim().min(1, empty).max(max, `Keep this under ${max} characters`).regex(plain, NO_BRACKETS);
/** null is "the school's own"; an emptied box ("") stays empty, and its line is not printed. */
const orNull = (max: number) =>
  z
    .string({ invalid_type_error: "This must be text" })
    .trim()
    .max(max, `Keep this under ${max} characters`)
    .regex(plain, NO_BRACKETS)
    .nullish()
    .transform((v) => v ?? null);

/** A part of the sheet the school can leave out: null is left out. */
const optional = z.string({ invalid_type_error: "This must be text" }).trim().max(40, "Keep this under 40 characters").regex(plain, NO_BRACKETS).nullable().default(null);

const marksheetDesignSchema = z.object({
  studentFields: z.array(z.object({ key: z.enum(MARKSHEET_FIELD_KEYS), label: word("Name this field", 40), size: z.enum(MARKSHEET_FIELD_SIZES).default("half") })).max(MARKSHEET_LIMITS.studentFields, "That is too many fields"),
  summary: z.array(z.object({ key: z.enum(MARKSHEET_SUMMARY_KEYS), label: word("Name this line", 40) })).max(MARKSHEET_LIMITS.summary, "That is too many lines"),
  tableTitle: optional,
  totalColumn: optional,
  totalRow: optional,
  percentageRow: optional,
  summaryPairs: z.boolean().default(false),
});

/** The marksheet's whole design: the look, the header and footer, and the lines around the marks. `design` left out stays as it is. */
export const marksheetLetterheadSchema = z.object({
  layout: z.enum(MARKSHEET_LAYOUTS, { errorMap: () => ({ message: "Choose a layout" }) }),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Choose a colour"),
  textSize: z.enum(MARKSHEET_TEXT_SIZES, { errorMap: () => ({ message: "Choose the text size" }) }),
  title: z.string().trim().max(80, "Keep the title under 80 characters").regex(plain, NO_BRACKETS).default(""),
  titleColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Choose a colour").nullable().default(null),
  showSession: z.boolean().default(false),
  fieldStyle: z.enum(MARKSHEET_FIELD_STYLES).default("lines"),
  signaturesInTable: z.boolean().default(false),
  watermarkLogo: z.boolean().default(false),
  watermarkName: z.boolean().default(false),
  name: orNull(150),
  topLine: orNull(200),
  address: orNull(250),
  email: orNull(120),
  phone: orNull(120),
  showLogo: z.boolean().default(true),
  signatures: z.array(word("Name this signature", 40)).max(MARKSHEET_LIMITS.signatures, `Up to ${MARKSHEET_LIMITS.signatures} signatures`),
  footerNote: orNull(200),
  design: marksheetDesignSchema.optional(),
});
export type MarksheetLetterheadInput = z.output<typeof marksheetLetterheadSchema>;
