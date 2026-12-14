import { z } from "zod";
import { indiaNow } from "../../../utils/clock";
import { MAX_RANGE_DAYS, USE_PLATFORMS } from "../constants";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a date").refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00.000Z`)), "Enter a date");

/** `?from=2026-12-01&to=2026-12-13`; today when left out. */
export const rangeQuerySchema = z
  .object({ from: day.optional(), to: day.optional() })
  .transform((v) => ({ from: v.from ?? v.to ?? indiaNow().date, to: v.to ?? indiaNow().date }))
  .superRefine(({ from, to }, ctx) => {
    if (from > to) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["from"], message: "The first day is after the last day" });
    else if ((Date.parse(to) - Date.parse(from)) / 86_400_000 >= MAX_RANGE_DAYS) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["from"], message: "Choose at most one year" });
  });

export const pingSchema = z.object({ platform: z.enum(USE_PLATFORMS) });

export type RangeQueryInput = z.infer<typeof rangeQuerySchema>;
