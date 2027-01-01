import { NextFunction, Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendCreated, sendOk } from "../../../utils/response";
import type {
  BlockInput,
  ChatMessagesQuery,
  ChatStudentsQuery,
  HideMessageInput,
  MessageIdParams,
  ReportActionInput,
  ReportIdParams,
  ReportInput,
  SendMessageInput,
} from "../schemas/chat.schemas";
import { ChatService, personDto } from "../services/chat.service";
import { standOf, type ChatCaller, type ChatStand } from "../services/chatRule";
import { ChatSafety } from "../services/chatSafety.service";
import { chatStudents } from "../services/chatStudents.service";

function me(req: Request): ChatCaller {
  if (!req.user?.tenantId) throw ApiError.forbidden("Chat is for the people of a school.", "FORBIDDEN");
  return { tenantId: req.user.tenantId, userId: req.user.userId, role: req.user.role };
}

/**
 * The other person's id as the database writes it (24 lowercase hex letters). An id typed in capitals is the same person to MongoDB, but the
 * conversation's key (`pair`) and the "is it me?" check compare text, so one kept as typed would be a conversation nobody reads.
 */
const otherOf = (req: Request) => (req.params.userId as string).toLowerCase();

/** The other person is someone to me (services/chatRule.ts). 404 before 400: checked before the message. */
export const personExists = asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
  const stand = await standOf(me(req), otherOf(req));
  if (!stand) throw ApiError.notFound("Person not found", "CHAT_PERSON_NOT_FOUND");
  res.locals.stand = stand;
  next();
});

/** And may be written to now: a conversation from before (another class, another teacher) is only read. Placed after `personExists`. */
export const mayWrite = (_req: Request, res: Response, next: NextFunction) => {
  const { closed } = res.locals.stand as ChatStand;
  next(closed ? ApiError.forbidden(closed, "CHAT_CLOSED") : undefined);
};

export const listChatPeople = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ChatService.people(me(req))));

export const getChatPerson = asyncHandler(async (req: Request, res: Response) => sendOk(res, personDto(res.locals.stand as ChatStand, me(req).userId)));

export const listChatStudents = asyncHandler(async (req: Request, res: Response) => sendOk(res, await chatStudents(me(req), req.validatedQuery as ChatStudentsQuery)));

export const getChatUnread = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ChatService.unread(me(req))));

export const listChatMessages = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ChatService.messages(me(req), otherOf(req), req.validatedQuery as ChatMessagesQuery)));

export const sendChatMessage = asyncHandler(async (req: Request, res: Response) => sendCreated(res, await ChatService.send(me(req), otherOf(req), (req.validatedBody as SendMessageInput).text)));

export const readChat = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ChatService.read(me(req), otherOf(req))));

/** Blocks the person or takes it back; answers with them as they are now. */
export const blockChatPerson = asyncHandler(async (req: Request, res: Response) => {
  const caller = me(req);
  const before = res.locals.stand as ChatStand;
  await ChatSafety.setBlocked(caller, before, (req.validatedBody as BlockInput).blocked);
  return sendOk(res, personDto((await standOf(caller, before.userId)) ?? before, caller.userId));
});

export const hideChatMessage = asyncHandler(async (req: Request, res: Response) => {
  const { messageId } = req.validatedParams as MessageIdParams;
  await ChatSafety.setHidden(me(req), otherOf(req), messageId, (req.validatedBody as HideMessageInput).hidden);
  return sendOk(res, null);
});

export const reportChat = asyncHandler(async (req: Request, res: Response) => {
  await ChatSafety.report(me(req), res.locals.stand as ChatStand, req.validatedBody as ReportInput);
  return sendOk(res, null);
});

export const listChatReports = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ChatSafety.reports(me(req))));

export const actOnChatReport = asyncHandler(async (req: Request, res: Response) => {
  const { reportId } = req.validatedParams as ReportIdParams;
  return sendOk(res, await ChatSafety.act(me(req), reportId, (req.validatedBody as ReportActionInput).action));
});
