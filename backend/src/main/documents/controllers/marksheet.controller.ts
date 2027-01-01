import type { Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendOk } from "../../../utils/response";
import type { MarksheetLetterheadInput } from "../schemas/marksheet.schemas";
import { MarksheetService } from "../services/marksheet.service";

const school = (req: Request): string => {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.tenantId;
};

export const getMarksheet = asyncHandler(async (req: Request, res: Response) => sendOk(res, await MarksheetService.get(school(req))));
export const saveLetterhead = asyncHandler(async (req: Request, res: Response) => sendOk(res, await MarksheetService.saveDesign(school(req), req.validatedBody as MarksheetLetterheadInput), "Saved"));
export const saveMarksheetLogo = asyncHandler(async (req: Request, res: Response) => sendOk(res, await MarksheetService.saveLogo(school(req), req.file?.buffer), "Saved"));
export const removeMarksheetLogo = asyncHandler(async (req: Request, res: Response) => sendOk(res, await MarksheetService.removeLogo(school(req)), "Logo removed"));
