import { z } from "zod";
import { CHAT_TEXT_MAX, REPORT_ACTIONS, REPORT_NOTE_MAX, REPORT_REASONS, type ReportReason } from "../constants";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");

export const chatMessagesQuerySchema = z.object({
  before: objectId.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

/** `q`: part of the child's name or of the parent's. */
export const chatStudentsQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .max(60)
    .optional()
    .transform((value) => value || undefined),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(30),
});

export const sendMessageSchema = z.object({
  text: z.string({ required_error: "Write a message", invalid_type_error: "Write a message" }).trim().min(1, "Write a message").max(CHAT_TEXT_MAX, `A message can be ${CHAT_TEXT_MAX} letters at most`),
});

export const messageIdSchema = z.object({ messageId: objectId });
export const reportIdSchema = z.object({ reportId: objectId });

export const blockSchema = z.object({ blocked: z.boolean({ required_error: "Say whether to block or unblock", invalid_type_error: "Say whether to block or unblock" }) });

export const hideMessageSchema = z.object({ hidden: z.boolean({ required_error: "Say whether to hide or show", invalid_type_error: "Say whether to hide or show" }) });

/** `messageId`: one message of theirs; without it the report is about the person. */
export const reportSchema = z.object({
  reason: z.enum(Object.keys(REPORT_REASONS) as [ReportReason, ...ReportReason[]], { errorMap: () => ({ message: "Choose a reason" }) }),
  note: z
    .string()
    .trim()
    .max(REPORT_NOTE_MAX, `A note can be ${REPORT_NOTE_MAX} letters at most`)
    .nullish()
    .transform((value) => value || null),
  messageId: objectId.nullish(),
});

export const reportActionSchema = z.object({ action: z.enum(REPORT_ACTIONS, { errorMap: () => ({ message: "Choose what to do" }) }) });

export type ChatMessagesQuery = z.infer<typeof chatMessagesQuerySchema>;
export type ChatStudentsQuery = z.infer<typeof chatStudentsQuerySchema>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
export type MessageIdParams = z.infer<typeof messageIdSchema>;
export type ReportIdParams = z.infer<typeof reportIdSchema>;
export type BlockInput = z.infer<typeof blockSchema>;
export type HideMessageInput = z.infer<typeof hideMessageSchema>;
export type ReportInput = z.infer<typeof reportSchema>;
export type ReportActionInput = z.infer<typeof reportActionSchema>;
