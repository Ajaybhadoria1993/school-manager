import { z } from "zod";
import { MAX_EXAM_NAME } from "../../exams/constants";
import { nameKeyOf } from "../../tenants/services/tenantFactory";
import { MARKSHEET_FIELD_KEYS, MARKSHEET_FIELD_SIZES, MARKSHEET_FIELD_STYLES, MARKSHEET_LAYOUTS, MARKSHEET_LIMITS, MARKSHEET_SUMMARY_KEYS, MARKSHEET_TEXT_SIZES } from "../marksheet.constants";
import { objectId } from "./documents.schemas";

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

const MARK = "A number from 1 to 1000, G or empty";
/** One box of a subject's line under one exam. */
const cell = z.union([z.number().int(MARK).min(1, MARK).max(1000, MARK), z.literal("grade"), z.null()], { errorMap: () => ({ message: MARK }) });
const part = z.object({
  name: z.string().trim().max(20, "Keep this under 20 characters").regex(plain, NO_BRACKETS).default(""),
  cells: z.array(cell).max(MARKSHEET_LIMITS.columns),
});

/** A part of the sheet the school can leave out: null is left out. */
const optional = z.string({ invalid_type_error: "This must be text" }).trim().max(40, "Keep this under 40 characters").regex(plain, NO_BRACKETS).nullable().default(null);

const listedOnce = (names: string[]) => new Set(names.map((n) => n.toLowerCase())).size === names.length;

export const marksheetTemplateSchema = z
  .object({
    name: word("Name the template", 60),
    classIds: z.array(objectId).max(MARKSHEET_LIMITS.classes).transform((ids) => [...new Set(ids)]),
    studentFields: z.array(z.object({ key: z.enum(MARKSHEET_FIELD_KEYS), label: word("Name this field", 40), size: z.enum(MARKSHEET_FIELD_SIZES).default("half") })).max(MARKSHEET_LIMITS.studentFields, "That is too many fields"),
    columns: z
      .array(
        z.object({
          label: word("Name this column", 30),
          counts: z.number({ invalid_type_error: "Enter a percentage" }).min(1, "1 to 100 per cent").max(100, "1 to 100 per cent").default(100),
          exam: orNull(MAX_EXAM_NAME),
        })
      )
      .min(1, "Add at least one column")
      .max(MARKSHEET_LIMITS.columns, `A sheet has up to ${MARKSHEET_LIMITS.columns} columns`),
    subjects: z
      .array(z.object({ name: word("Name this subject", 60), parts: z.array(part).min(1, "Add at least one line").max(MARKSHEET_LIMITS.parts, `A subject has up to ${MARKSHEET_LIMITS.parts} lines`) }))
      .min(1, "Add at least one subject")
      .max(MARKSHEET_LIMITS.subjects, "That is too many subjects"),
    summary: z.array(z.object({ key: z.enum(MARKSHEET_SUMMARY_KEYS), label: word("Name this line", 40) })).max(MARKSHEET_LIMITS.summary, "That is too many lines"),
    tableTitle: optional,
    totalColumn: optional,
    totalRow: optional,
    percentageRow: optional,
    summaryPairs: z.boolean().default(false),
  })
  .superRefine((v, ctx) => {
    v.subjects.forEach((s, i) => {
      s.parts.forEach((p, j) => {
        const at = ["subjects", i, "parts", j];
        if (p.cells.length !== v.columns.length) ctx.addIssue({ code: "custom", path: [...at, "cells"], message: "Fill a box for every exam" });
        if (s.parts.length > 1 && !p.name) ctx.addIssue({ code: "custom", path: [...at, "name"], message: "Name this line" });
      });
      if (!listedOnce(s.parts.map((p) => p.name)) && s.parts.every((p) => p.name)) ctx.addIssue({ code: "custom", path: ["subjects", i, "parts"], message: "A line is listed once" });
    });
    if (!listedOnce(v.subjects.map((s) => s.name))) ctx.addIssue({ code: "custom", path: ["subjects"], message: "A subject is listed once" });
    if (!listedOnce(v.columns.map((c) => c.label))) ctx.addIssue({ code: "custom", path: ["columns"], message: "Two columns have the same name" });
    else if (!listedOnce(v.columns.map((c) => nameKeyOf(c.exam || c.label)))) ctx.addIssue({ code: "custom", path: ["columns"], message: "Two columns take the marks of the same exam" });
  });
export type MarksheetTemplateInput = z.output<typeof marksheetTemplateSchema>;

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
});
export type MarksheetLetterheadInput = z.output<typeof marksheetLetterheadSchema>;
