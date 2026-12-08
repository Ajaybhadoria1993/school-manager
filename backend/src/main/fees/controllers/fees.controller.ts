import type { Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendCreated, sendOk } from "../../../utils/response";
import type { CopyInput, FeeItemInput, FullPayInput, PlanInput, ReminderInput, LateFineInput, SectionsInput } from "../schemas/fees.schemas";
import { FeeReminderService } from "../services/feeReminder.service";
import { FeeSectionsService } from "../services/feeSections.service";
import { FeeStructureService } from "../services/feeStructure.service";

/** The caller's own school, from the signed-in user, never from the request. */
const school = (req: Request): string => {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.tenantId;
};
/** Who is making the change (written on the fees as "last updated by"). */
const who = (req: Request): string => {
  if (!req.user) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.userId;
};
const params = (req: Request) => req.validatedParams as { classId: string; itemId: string };

/** The class in the address is the caller's school's, or nothing else about the request is looked at. */
export const classExists = asyncHandler(async (req: Request, _res: Response, next) => {
  await FeeStructureService.classOf(school(req), params(req).classId);
  next();
});

export const getStructure = asyncHandler(async (req: Request, res: Response) => sendOk(res, await FeeStructureService.get(school(req))));
export const addItem = asyncHandler(async (req: Request, res: Response) =>
  sendCreated(res, await FeeStructureService.addItem(school(req), who(req), params(req).classId, req.validatedBody as FeeItemInput), "Fee added")
);
export const updateItem = asyncHandler(async (req: Request, res: Response) =>
  sendOk(res, await FeeStructureService.updateItem(school(req), who(req), params(req).classId, params(req).itemId, req.validatedBody as FeeItemInput), "Fee saved")
);
export const removeItem = asyncHandler(async (req: Request, res: Response) => sendOk(res, await FeeStructureService.removeItem(school(req), who(req), params(req).classId, params(req).itemId), "Fee removed"));
export const setPlan = asyncHandler(async (req: Request, res: Response) => sendOk(res, await FeeStructureService.setPlan(school(req), who(req), params(req).classId, req.validatedBody as PlanInput), "Instalments saved"));
export const setFullPay = asyncHandler(async (req: Request, res: Response) => sendOk(res, await FeeStructureService.setFullPay(school(req), who(req), params(req).classId, req.validatedBody as FullPayInput), "Discount saved"));
export const removeFullPay = asyncHandler(async (req: Request, res: Response) => sendOk(res, await FeeStructureService.removeFullPay(school(req), who(req), params(req).classId), "Discount removed"));
export const copyFees = asyncHandler(async (req: Request, res: Response) =>
  sendOk(res, await FeeStructureService.copy(school(req), who(req), params(req).classId, (req.validatedBody as CopyInput).toClassIds), "Fees copied")
);
export const saveSections = asyncHandler(async (req: Request, res: Response) => sendOk(res, await FeeSectionsService.save(school(req), (req.validatedBody as SectionsInput).sections), "Sections saved"));
export const saveLateFine = asyncHandler(async (req: Request, res: Response) => sendOk(res, await FeeReminderService.saveLateFine(school(req), req.validatedBody as LateFineInput), "Late fine saved"));
export const saveReminder = asyncHandler(async (req: Request, res: Response) => sendOk(res, await FeeReminderService.save(school(req), req.validatedBody as ReminderInput), "Reminder saved"));
