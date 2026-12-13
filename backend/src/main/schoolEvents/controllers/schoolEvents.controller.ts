import type { Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendCreated, sendOk } from "../../../utils/response";
import type { CancelInput, ChoiceInput, EventInput, PayInput, StudentsQuery } from "../schemas/schoolEvents.schemas";
import { SchoolEventsService } from "../services/schoolEvents.service";

const school = (req: Request): string => {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.tenantId;
};
const who = (req: Request): string => {
  if (!req.user) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.userId;
};
const params = (req: Request) => req.validatedParams as { id: string; studentId?: string; receiptId?: string };
const body = <T>(req: Request) => req.validatedBody as T;

/** 404 before 400: the event is the caller's school's before the body is looked at. */
export const eventExists = asyncHandler(async (req: Request, _res: Response, next) => {
  await SchoolEventsService.exists(school(req), params(req).id);
  next();
});

export const listEvents = asyncHandler(async (req: Request, res: Response) => sendOk(res, await SchoolEventsService.list(school(req))));
export const getEvent = asyncHandler(async (req: Request, res: Response) => sendOk(res, await SchoolEventsService.get(school(req), params(req).id)));
export const createEvent = asyncHandler(async (req: Request, res: Response) => sendCreated(res, await SchoolEventsService.create(school(req), who(req), body<EventInput>(req)), "Event saved"));
export const updateEvent = asyncHandler(async (req: Request, res: Response) => sendOk(res, await SchoolEventsService.update(school(req), params(req).id, body<EventInput>(req)), "Event saved"));
export const removeEvent = asyncHandler(async (req: Request, res: Response) => sendOk(res, await SchoolEventsService.remove(school(req), params(req).id), "Event taken off"));
export const listStudents = asyncHandler(async (req: Request, res: Response) => sendOk(res, await SchoolEventsService.students(school(req), params(req).id, req.validatedQuery as StudentsQuery)));
export const payForStudent = asyncHandler(async (req: Request, res: Response) =>
  sendCreated(res, await SchoolEventsService.pay(school(req), who(req), params(req).id, params(req).studentId!, body<PayInput>(req)), "Money taken")
);
export const chooseForStudent = asyncHandler(async (req: Request, res: Response) => sendOk(res, await SchoolEventsService.choose(school(req), who(req), params(req).id, params(req).studentId!, body<ChoiceInput>(req))));
export const listReceipts = asyncHandler(async (req: Request, res: Response) => sendOk(res, await SchoolEventsService.receipts(school(req), params(req).id)));
export const cancelReceipt = asyncHandler(async (req: Request, res: Response) =>
  sendOk(res, await SchoolEventsService.cancelReceipt(school(req), who(req), params(req).id, params(req).receiptId!, body<CancelInput>(req)), "Receipt cancelled")
);
