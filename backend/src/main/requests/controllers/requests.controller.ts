import type { NextFunction, Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendCreated, sendOk } from "../../../utils/response";
import type { CreateRequestInput, DecideInput, ListRequestsQuery } from "../schemas/requests.schemas";
import { ChangeRequestService } from "../services/changeRequest.service";
import { describe, pageOf } from "../services/describe";

const school = (req: Request): string => {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.tenantId;
};
const callerOf = (req: Request) => ({ userId: req.user!.userId, role: req.user!.role });

/** The school admin, the principal when the admin allows it, and whoever was given *requests.decide*. */
export const deciders = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  if (!(await ChangeRequestService.mayDecide(school(req), req.user!))) throw ApiError.forbidden("Only the school admin answers requests", "FORBIDDEN");
  next();
});

export const createRequest = asyncHandler(async (req: Request, res: Response) => {
  const input = req.validatedBody as CreateRequestInput;
  const target = { kind: input.kind, targetId: input.targetId, part: input.part };
  const about = await describe(school(req), target);
  return sendCreated(res, await ChangeRequestService.create(school(req), callerOf(req), target, input.reason, about), "Request sent to the school admin");
});

export const listRequests = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ChangeRequestService.list(school(req), (req.validatedQuery as ListRequestsQuery).status)));
export const myRequests = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ChangeRequestService.mine(school(req), req.user!.userId)));
export const decideRequest = asyncHandler(async (req: Request, res: Response) => {
  const { approve, note } = req.validatedBody as DecideInput;
  const id = (req.validatedParams as { id: string }).id;
  return sendOk(res, await ChangeRequestService.decide(school(req), callerOf(req), id, approve, note ?? null, pageOf), approve ? "Request accepted" : "Request declined");
});

export const getSettings = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ChangeRequestService.settings(school(req))));
export const saveSettings = asyncHandler(async (req: Request, res: Response) =>
  sendOk(res, await ChangeRequestService.saveSettings(school(req), req.user!.userId, (req.validatedBody as { principalMayDecide: boolean }).principalMayDecide), "Saved")
);
