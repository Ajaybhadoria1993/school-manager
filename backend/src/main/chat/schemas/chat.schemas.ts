import { z } from "zod";
import { CHAT_TEXT_MAX } from "../constants";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");

export const chatMessagesQuerySchema = z.object({
  before: objectId.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export const sendMessageSchema = z.object({
  text: z.string({ required_error: "Write a message", invalid_type_error: "Write a message" }).trim().min(1, "Write a message").max(CHAT_TEXT_MAX, `A message can be ${CHAT_TEXT_MAX} letters at most`),
});

export type ChatMessagesQuery = z.infer<typeof chatMessagesQuerySchema>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
