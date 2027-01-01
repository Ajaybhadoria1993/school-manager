import { z } from "zod";
import { optional } from "../../../utils/formFields";
import { givenMarksSchema } from "../../exams/schemas/exams.schemas";
import { CHANGE_KINDS, MAX_NOTE, MAX_REASON } from "../constants";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");
const NO_ANGLES = /^[^<>]*$/;

export const idParamSchema = z.object({ id: objectId });

export const createRequestSchema = z.object({
  kind: z.enum(CHANGE_KINDS, { errorMap: () => ({ message: "Choose what to change" }) }),
  targetId: objectId,
  part: z.string().trim().min(1, "Choose what to change").max(80),
  reason: z
    .string({ required_error: "Write why it must be changed", invalid_type_error: "Write why it must be changed" })
    .trim()
    .min(3, "Write why it must be changed")
    .max(MAX_REASON, `Keep the reason under ${MAX_REASON} characters`)
    .regex(NO_ANGLES, "The reason cannot contain < or >"),
  /** The new marks, for a child's marks: written as the request is accepted. Left out by an app from before, whose request allows one change. */
  newMarks: givenMarksSchema.optional(),
}).refine((r) => !r.newMarks || r.kind === "marks" || r.kind === "test_marks", { path: ["newMarks"], message: "Only a request for marks carries new marks" });
export type CreateRequestInput = z.infer<typeof createRequestSchema>;

export const listRequestsSchema = z.object({ status: z.enum(["pending", "all"]).default("pending") });
export type ListRequestsQuery = z.infer<typeof listRequestsSchema>;

export const decideSchema = z.object({
  approve: z.boolean({ required_error: "Accept or decline", invalid_type_error: "Accept or decline" }),
  note: optional(z.string().trim().max(MAX_NOTE, `Keep the note under ${MAX_NOTE} characters`).regex(NO_ANGLES, "The note cannot contain < or >")),
});
export type DecideInput = z.infer<typeof decideSchema>;

export const settingsSchema = z.object({ principalMayDecide: z.boolean({ required_error: "Choose yes or no", invalid_type_error: "Choose yes or no" }) });
