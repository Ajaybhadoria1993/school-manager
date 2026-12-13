import { z } from "zod";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");

/** `?areas=students,fees&record=<id>&before=<id>&limit=30`: a page's modules, one record, and where the page above ended. */
export const historyQuerySchema = z.object({
  areas: z
    .string()
    .max(300)
    .optional()
    .transform((v) => (v ? v.split(",").map((a) => a.trim()).filter((a) => /^[a-z-]{2,30}$/.test(a)) : undefined)),
  record: objectId.optional(),
  before: objectId.optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export type HistoryQueryInput = z.infer<typeof historyQuerySchema>;
