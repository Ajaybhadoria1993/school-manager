import type { Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendOk } from "../../../utils/response";
import type { RangeQueryInput } from "../schemas/loginActivity.schemas";
import { LoginActivityService } from "../services/loginActivity.service";

const schoolOf = (req: Request): string => {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.tenantId;
};

export const pingLoginActivity = asyncHandler(async (req: Request, res: Response) => {
  await LoginActivityService.used(req.user!, (req.validatedBody as { platform: "web" | "app" }).platform);
  sendOk(res, null);
});

export const listLoginActivity = asyncHandler(async (req: Request, res: Response) => {
  sendOk(res, await LoginActivityService.list(schoolOf(req), req.validatedQuery as RangeQueryInput));
});

export const personLoginActivity = asyncHandler(async (req: Request, res: Response) => {
  sendOk(res, await LoginActivityService.person(schoolOf(req), String(req.params.userId), req.validatedQuery as RangeQueryInput));
});
