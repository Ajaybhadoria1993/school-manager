import { NextFunction, Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendCreated, sendOk } from "../../../utils/response";
import type { ChatMessagesQuery, SendMessageInput } from "../schemas/chat.schemas";
import { ChatService } from "../services/chat.service";

function me(req: Request): { tenantId: string; userId: string } {
  if (!req.user?.tenantId) throw ApiError.forbidden("Chat is for the people of a school.", "FORBIDDEN");
  return { tenantId: req.user.tenantId, userId: req.user.userId };
}

/**
 * The other person's id as the database writes it (24 lowercase hex letters). An id typed in capitals is the same person to MongoDB, but the
 * conversation's key (`pair`) and the "is it me?" check compare text, so one kept as typed would be a conversation nobody reads.
 */
const otherOf = (req: Request) => (req.params.userId as string).toLowerCase();

/** 404 before 400: the person is checked before the message. */
export const personExists = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const { tenantId, userId } = me(req);
  await ChatService.personOf(tenantId, userId, otherOf(req));
  next();
});

export const listChatPeople = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = me(req);
  return sendOk(res, await ChatService.people(tenantId, userId));
});

export const getChatUnread = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = me(req);
  return sendOk(res, await ChatService.unread(tenantId, userId));
});

export const listChatMessages = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = me(req);
  return sendOk(res, await ChatService.messages(tenantId, userId, otherOf(req), req.validatedQuery as ChatMessagesQuery));
});

export const sendChatMessage = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = me(req);
  return sendCreated(res, await ChatService.send(tenantId, userId, otherOf(req), (req.validatedBody as SendMessageInput).text));
});

export const readChat = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = me(req);
  return sendOk(res, await ChatService.read(tenantId, userId, otherOf(req)));
});
