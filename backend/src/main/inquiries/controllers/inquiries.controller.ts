import { OWN_LINK_DAYS } from "../../accounts/constants";
import { signPaper } from "../../accounts/services/shareLink.service";
import type { Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendCreated, sendFile, sendOk } from "../../../utils/response";
import type { CreateInquiryInput, CreatePersonInput, FollowUpInput, ListQuery, PersonListQuery, UpdateInquiryInput, UpdatePersonInput } from "../schemas/inquiries.schemas";
import { InquiryService } from "../services/inquiries.service";
import { PeopleInquiryService } from "../services/people.service";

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

export const familyOfNumber = asyncHandler(async (req: Request, res: Response) => sendOk(res, await InquiryService.studyingHere(school(req), (req.validatedBody as { mobile: string }).mobile)));
export const listInquiries = asyncHandler(async (req: Request, res: Response) => sendOk(res, await InquiryService.list(school(req), req.validatedQuery as ListQuery)));
export const getInquiry = asyncHandler(async (req: Request, res: Response) => sendOk(res, await InquiryService.get(school(req), idOf(req))));
export const createInquiry = asyncHandler(async (req: Request, res: Response) => sendCreated(res, await InquiryService.create(school(req), userOf(req), req.validatedBody as CreateInquiryInput), "Inquiry saved"));
export const updateInquiry = asyncHandler(async (req: Request, res: Response) => sendOk(res, await InquiryService.update(school(req), idOf(req), req.validatedBody as UpdateInquiryInput), "Inquiry saved"));
export const addFollowUp = asyncHandler(async (req: Request, res: Response) => sendCreated(res, await InquiryService.addFollowUp(school(req), userOf(req), idOf(req), req.validatedBody as FollowUpInput), "Follow-up saved"));
export const markAdmitted = asyncHandler(async (req: Request, res: Response) => {
  const { studentId, childId } = req.validatedBody as { studentId: string; childId?: string };
  const done = await InquiryService.markAdmitted(school(req), userOf(req), idOf(req), studentId, childId);
  return sendOk(res, done, done.status === "admitted" ? "Inquiry closed as admitted" : "Child marked as admitted");
});

/** The thank-you on WhatsApp, asked for with a button (docs/whatsapp.md). */
export const thankInquiry = asyncHandler(async (req: Request, res: Response) => sendOk(res, await InquiryService.sendOnWhatsApp(school(req), idOf(req)), "Sent on WhatsApp"));
export const thankPerson = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PeopleInquiryService.sendOnWhatsApp(school(req), idOf(req)), "Sent on WhatsApp"));

// Teachers, staff and anyone else who came (docs/inquiries.md > People).
export const personExists = asyncHandler(async (req, _res, next) => {
  await PeopleInquiryService.exists(school(req), idOf(req));
  next();
});
export const listPeople = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PeopleInquiryService.list(school(req), req.validatedQuery as PersonListQuery)));
export const createPerson = asyncHandler(async (req: Request, res: Response) => sendCreated(res, await PeopleInquiryService.create(school(req), userOf(req), req.validatedBody as CreatePersonInput), "Saved"));
export const updatePerson = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PeopleInquiryService.update(school(req), idOf(req), req.validatedBody as UpdatePersonInput), "Saved"));
export const savePersonResume = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PeopleInquiryService.saveResume(school(req), idOf(req), req.file), "Resume saved"));
export const downloadPersonResume = asyncHandler(async (req: Request, res: Response) => sendFile(res, await PeopleInquiryService.resumeFile(school(req), idOf(req))));
/** A link that opens the resume without signing in, for the phone app (its browser shows or saves it); it works for one day. */
export const sharePersonResume = asyncHandler(async (req: Request, res: Response) => {
  const file = await PeopleInquiryService.resumeFile(school(req), idOf(req));
  const { token, expiresAt } = signPaper({ school: school(req), kind: "inquiry-resume", id: idOf(req) }, OWN_LINK_DAYS);
  return sendOk(res, { url: `${req.protocol}://${req.get("host")}/api/v1/shared/${token}`, expiresAt: expiresAt.toISOString(), fileName: file.fileName });
});
export const removePersonResume = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PeopleInquiryService.removeResume(school(req), idOf(req)), "Resume removed"));
