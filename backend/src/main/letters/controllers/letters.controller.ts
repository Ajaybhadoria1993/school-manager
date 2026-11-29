import type { Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendCreated, sendOk } from "../../../utils/response";
import type { LetterPersonType } from "../models/Letter";
import type { AddTemplateInput, ChangeTemplateInput, CreateLetterInput } from "../schemas/letters.schemas";
import { LetterService } from "../services/letters.service";
import { LetterTemplateService } from "../services/letterTemplates.service";

const school = (req: Request): string => {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.tenantId;
};
const userOf = (req: Request) => {
  if (!req.user) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.userId;
};
const idOf = (req: Request) => (req.validatedParams as { id: string }).id;
const keyOf = (req: Request) => (req.validatedParams as { key: string }).key;
const personAsked = (req: Request) => req.validatedParams as { type: LetterPersonType; id: string };

/** "Is there such a record of this school" is asked before the body is read (404 before 400). */
export const personExists = asyncHandler(async (req, _res, next) => {
  const { type, id } = personAsked(req);
  await LetterService.person(school(req), type, id);
  next();
});
export const letterExists = asyncHandler(async (req, _res, next) => {
  await LetterService.exists(school(req), idOf(req));
  next();
});
export const templateExists = asyncHandler(async (req, _res, next) => {
  await LetterTemplateService.exists(school(req), keyOf(req));
  next();
});

export const listPeople = asyncHandler(async (req: Request, res: Response) => sendOk(res, await LetterService.people(school(req))));
export const getLetter = asyncHandler(async (req: Request, res: Response) => sendOk(res, await LetterService.get(school(req), idOf(req))));
export const createLetter = asyncHandler(async (req: Request, res: Response) => {
  const { type, id } = personAsked(req);
  return sendCreated(res, await LetterService.create(school(req), userOf(req), type, id, req.validatedBody as CreateLetterInput), "Letter made");
});
export const cancelLetter = asyncHandler(async (req: Request, res: Response) => sendOk(res, await LetterService.cancel(school(req), userOf(req), idOf(req), (req.validatedBody as { reason: string }).reason), "Letter cancelled"));

export const listMine = asyncHandler(async (req: Request, res: Response) => sendOk(res, await LetterService.mine(school(req), userOf(req))));
export const getMine = asyncHandler(async (req: Request, res: Response) => sendOk(res, await LetterService.getMine(school(req), userOf(req), idOf(req))));

export const getTemplates = asyncHandler(async (req: Request, res: Response) => sendOk(res, await LetterTemplateService.get(school(req))));
export const addTemplate = asyncHandler(async (req: Request, res: Response) => sendCreated(res, await LetterTemplateService.add(school(req), req.validatedBody as AddTemplateInput), "Template added"));
export const changeTemplate = asyncHandler(async (req: Request, res: Response) => sendOk(res, await LetterTemplateService.rewrite(school(req), keyOf(req), req.validatedBody as ChangeTemplateInput), "Template saved"));
export const selectTemplate = asyncHandler(async (req: Request, res: Response) => sendOk(res, await LetterTemplateService.select(school(req), keyOf(req)), "This template is used now"));
export const removeTemplate = asyncHandler(async (req: Request, res: Response) => sendOk(res, await LetterTemplateService.remove(school(req), keyOf(req)), "Done"));
