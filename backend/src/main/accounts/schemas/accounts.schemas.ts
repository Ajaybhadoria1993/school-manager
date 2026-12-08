import { z } from "zod";
import { PAPER_KINDS } from "../constants";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Not a valid id");

export const paperParamsSchema = z.object({ kind: z.enum(PAPER_KINDS), id: objectId });
export const paperQuerySchema = z.object({ sub: objectId.optional() });
/** `notify`: also tell the parents of a fee paper in their app. */
export const shareSchema = z.object({ sub: objectId.optional(), notify: z.boolean().optional() });
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);
/** The days of a report: both given. */
export const rangeQuerySchema = z.object({ from: z.string({ required_error: "Choose the first day" }).refine(isDay, "Choose the first day"), to: z.string({ required_error: "Choose the last day" }).refine(isDay, "Choose the last day") });
export type RangeQuery = z.infer<typeof rangeQuerySchema>;

export const tokenParamsSchema = z.object({ token: z.string().min(20).max(2000) });

export type ShareInput = z.infer<typeof shareSchema>;
