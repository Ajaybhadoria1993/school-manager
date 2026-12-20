import type { NextFunction, Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendCreated, sendOk } from "../../../utils/response";
import type { MarksheetLetterheadInput, MarksheetTemplateInput } from "../schemas/marksheet.schemas";
import { MarksheetService } from "../services/marksheet.service";

const school = (req: Request): string => {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.tenantId;
};
const idOf = (req: Request) => (req.validatedParams as { id: string }).id;

/** 404 before 400: another school's template does not exist, whatever the body says. */
export const marksheetExists = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  await MarksheetService.exists(school(req), idOf(req));
  next();
});

export const getMarksheet = asyncHandler(async (req: Request, res: Response) => sendOk(res, await MarksheetService.get(school(req))));
export const saveLetterhead = asyncHandler(async (req: Request, res: Response) => sendOk(res, await MarksheetService.saveLetterhead(school(req), req.validatedBody as MarksheetLetterheadInput), "Saved"));
export const saveMarksheetLogo = asyncHandler(async (req: Request, res: Response) => sendOk(res, await MarksheetService.saveLogo(school(req), req.file?.buffer), "Saved"));
export const removeMarksheetLogo = asyncHandler(async (req: Request, res: Response) => sendOk(res, await MarksheetService.removeLogo(school(req)), "Logo removed"));
export const createTemplate = asyncHandler(async (req: Request, res: Response) => sendCreated(res, await MarksheetService.create(school(req), req.validatedBody as MarksheetTemplateInput), "Template saved"));
export const saveTemplate = asyncHandler(async (req: Request, res: Response) => sendOk(res, await MarksheetService.update(school(req), idOf(req), req.validatedBody as MarksheetTemplateInput), "Saved"));
export const removeTemplate = asyncHandler(async (req: Request, res: Response) => sendOk(res, await MarksheetService.remove(school(req), idOf(req)), "Template removed"));
