import type { Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendOk } from "../../../utils/response";
import type { HistoryQueryInput } from "../schemas/history.schemas";
import { HistoryService } from "../services/history.service";

export const listHistory = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  sendOk(res, await HistoryService.list(req.user.tenantId, req.validatedQuery as HistoryQueryInput));
});
