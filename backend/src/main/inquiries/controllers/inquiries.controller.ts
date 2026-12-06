import type { Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendCreated, sendOk } from "../../../utils/response";
import type { CreateInquiryInput, FollowUpInput, ListQuery, UpdateInquiryInput } from "../schemas/inquiries.schemas";
import { InquiryService } from "../services/inquiries.service";

const school = (req: Request): string => {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.tenantId;
};
const userOf = (req: Request): string => {
  if (!req.user) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.userId;
};
const idOf = (req: Request) => (req.validatedParams as { id: string }).id;

/** "Is there such an inquiry of this school" is asked before the body is read (404 before 400). */
export const inquiryExists = asyncHandler(async (req, _res, next) => {
  await InquiryService.exists(school(req), idOf(req));
  next();
});

export const listInquiries = asyncHandler(async (req: Request, res: Response) => sendOk(res, await InquiryService.list(school(req), req.validatedQuery as ListQuery)));
export const getInquiry = asyncHandler(async (req: Request, res: Response) => sendOk(res, await InquiryService.get(school(req), idOf(req))));
export const createInquiry = asyncHandler(async (req: Request, res: Response) => sendCreated(res, await InquiryService.create(school(req), userOf(req), req.validatedBody as CreateInquiryInput), "Inquiry saved"));
export const updateInquiry = asyncHandler(async (req: Request, res: Response) => sendOk(res, await InquiryService.update(school(req), idOf(req), req.validatedBody as UpdateInquiryInput), "Inquiry saved"));
export const addFollowUp = asyncHandler(async (req: Request, res: Response) => sendCreated(res, await InquiryService.addFollowUp(school(req), userOf(req), idOf(req), req.validatedBody as FollowUpInput), "Follow-up saved"));
export const markAdmitted = asyncHandler(async (req: Request, res: Response) => sendOk(res, await InquiryService.markAdmitted(school(req), userOf(req), idOf(req), (req.validatedBody as { studentId: string }).studentId), "Inquiry closed as admitted"));
