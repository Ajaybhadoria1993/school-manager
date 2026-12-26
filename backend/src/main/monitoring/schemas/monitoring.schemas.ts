import { z } from "zod";
import { isRealDay } from "../../../utils/calendarDay";
import { LOG_KINDS } from "../constants";

const day = z.string().refine(isRealDay, "Enter a real date");

/** Which logs: a school's id or "platform" (about no school), a kind, and days from / to. Nothing: every log. */
export const logFilterSchema = z
  .object({
    schoolId: z.union([z.literal("platform"), z.string().regex(/^[a-f\d]{24}$/i, "Invalid school")]).optional(),
    kind: z.enum(LOG_KINDS).optional(),
    from: day.optional(),
    to: day.optional(),
  })
  .refine((f) => !f.from || !f.to || f.from <= f.to, { message: "The first day must be on or before the last day", path: ["to"] });

export const logListSchema = logFilterSchema.and(z.object({ page: z.coerce.number().int().min(1).max(10_000).default(1) }));

export const logIdSchema = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, "Invalid id") });
