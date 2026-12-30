import type { Request, Response } from "express";
import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { maySchool } from "../../../middleware/permission";
import { asyncHandler } from "../../../utils/asyncHandler";
import { publishChange } from "../../../realtime/socket";
import { sendCreated, sendFile, sendOk } from "../../../utils/response";
import type { BusInput, BounceInput, ConfirmInput, DiscountInput, OwnLinesInput, PaymentInput, PlanInput, RefundInput, SettleInput, StudentListQuery, TypeInput, UploadInput } from "../schemas/fees.schemas";
import { changerOf, FeeConfirmService } from "../services/feeConfirm.service";
import { FeeUploadService } from "../services/feeUpload.service";
import { FeePaymentsService } from "../services/payments.service";
import { remindOnWhatsApp } from "../services/feeWhatsApp.service";
import { StudentFeesService, studentOf } from "../services/studentFees.service";

const school = (req: Request): string => {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.tenantId;
};
const who = (req: Request): string => {
  if (!req.user) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.userId;
};
/** The school admin and the principal may write an earlier day than today on money received or given back; nobody else. */
const anyDay = async (req: Request) => !!req.user && maySchool(req.user, "fees.backdate");
const params = (req: Request) => req.validatedParams as { studentId: string; paymentId: string; refundId: string; lineId: string };
const body = <T>(req: Request) => req.validatedBody as T;

/** The student in the address is the caller's school's, or nothing else about the request is looked at. */
export const studentExists = asyncHandler(async (req: Request, _res: Response, next) => {
  await studentOf(new Types.ObjectId(school(req)), params(req).studentId);
  next();
});

// ---- the fees that came into the session for single students ----------------------------------------------------------------------------
export const listToConfirm = asyncHandler(async (req: Request, res: Response) => sendOk(res, await FeeConfirmService.list(school(req))));
export const confirmFees = asyncHandler(async (req: Request, res: Response) => {
  const input = body<ConfirmInput>(req);
  const { done, left } = await FeeConfirmService.decide(school(req), who(req), input);
  const many = `${done} ${done === 1 ? "student" : "students"}`;
  const said = done === 0 ? "Nothing changed" : input.keep ? `Fees kept for ${many}` : `Class fees brought back for ${many}`;
  return sendOk(res, { done, left, ...(await FeeConfirmService.list(school(req))) }, said);
});
export const listConfirmPeople = asyncHandler(async (req: Request, res: Response) => sendOk(res, await FeeConfirmService.people(school(req))));
export const saveConfirmPeople = asyncHandler(async (req: Request, res: Response) => {
  const people = await FeeConfirmService.savePeople(school(req), body<{ userIds: string[] }>(req).userIds);
  // Their open screens get the page in the menu, or lose it, at once.
  publishChange({ tenantId: school(req), area: "permissions" });
  return sendOk(res, people, "Saved");
});

// ---- the upload of money already paid ----------------------------------------------------------------------------------------------------
export const uploadTemplate = asyncHandler(async (req: Request, res: Response) => sendFile(res, await FeeUploadService.template(school(req), (req.validatedQuery as { classId?: string }).classId)));
export const readUpload = asyncHandler(async (req: Request, res: Response) => {
  const tenantId = school(req);
  if (!req.file) throw ApiError.badRequest("Choose a file to upload.", "IMPORT_FILE_MISSING", [{ path: "file", message: "Choose a file to upload" }]);
  return sendOk(res, await FeeUploadService.read(tenantId, req.file.originalname, req.file.buffer, await anyDay(req)));
});
export const enterUpload = asyncHandler(async (req: Request, res: Response) => {
  const result = await FeeUploadService.enter(school(req), who(req), body<UploadInput>(req).rows, await anyDay(req));
  return sendOk(res, result, `${result.added} payments added`);
});

export const listStudentFees = asyncHandler(async (req: Request, res: Response) => sendOk(res, await StudentFeesService.list(school(req), req.validatedQuery as StudentListQuery)));
export const getAccount = asyncHandler(async (req: Request, res: Response) =>
  sendOk(res, await StudentFeesService.view(school(req), params(req).studentId, (req.validatedQuery as { yearId?: string }).yearId))
);
/** Asks the parent for the fee due, on WhatsApp. */
export const remindParent = asyncHandler(async (req: Request, res: Response) => sendOk(res, await remindOnWhatsApp(school(req), params(req).studentId), "Sent on WhatsApp"));
export const setStudentType = asyncHandler(async (req: Request, res: Response) => {
  const { studentIds, type } = body<TypeInput>(req);
  return sendOk(res, await StudentFeesService.setType(school(req), studentIds, type), "Saved");
});
export const setOptional = asyncHandler(async (req: Request, res: Response) =>
  sendOk(res, await StudentFeesService.setOptional(school(req), params(req).studentId, body<{ itemIds: string[] }>(req).itemIds), "Saved")
);
export const setDiscount = asyncHandler(async (req: Request, res: Response) =>
  sendOk(res, await StudentFeesService.setDiscount(school(req), who(req), params(req).studentId, body<DiscountInput>(req), await changerOf(req.user!)), "Discount saved")
);
export const removeDiscount = asyncHandler(async (req: Request, res: Response) => sendOk(res, await StudentFeesService.removeDiscount(school(req), params(req).studentId, await changerOf(req.user!)), "Discount removed"));
export const setOwnLines = asyncHandler(async (req: Request, res: Response) => sendOk(res, await StudentFeesService.setOwnLines(school(req), params(req).studentId, body<OwnLinesInput>(req), await changerOf(req.user!)), "Fees saved"));
export const setStudentPlan = asyncHandler(async (req: Request, res: Response) => sendOk(res, await StudentFeesService.setPlan(school(req), params(req).studentId, body<PlanInput>(req), await changerOf(req.user!)), "Instalments saved"));
export const setBus = asyncHandler(async (req: Request, res: Response) => sendOk(res, await StudentFeesService.setBus(school(req), who(req), params(req).studentId, body<BusInput>(req)), "Bus fee saved"));
export const waiveFine = asyncHandler(async (req: Request, res: Response) =>
  sendOk(res, await StudentFeesService.waiveFine(school(req), who(req), params(req).studentId, params(req).lineId, body<{ reason: string }>(req).reason), "Fine let go")
);
export const resetLines = asyncHandler(async (req: Request, res: Response) => sendOk(res, await StudentFeesService.resetLines(school(req), params(req).studentId, await changerOf(req.user!)), "Class fees brought back"));
export const takePayment = asyncHandler(async (req: Request, res: Response) =>
  sendCreated(res, await FeePaymentsService.take(school(req), who(req), params(req).studentId, body<PaymentInput>(req), await anyDay(req)), "Payment saved")
);
export const cancelPayment = asyncHandler(async (req: Request, res: Response) =>
  sendOk(res, await FeePaymentsService.cancel(school(req), who(req), params(req).studentId, params(req).paymentId, body<{ reason: string }>(req).reason), "Receipt cancelled")
);
export const clearPayment = asyncHandler(async (req: Request, res: Response) => {
  const account = await FeePaymentsService.clear(school(req), who(req), params(req).studentId, params(req).paymentId);
  const draft = account.payments.find((p) => p.id === params(req).paymentId)?.mode === "dd";
  sendOk(res, account, draft ? "Demand draft cleared" : "Cheque cleared");
});
export const bouncePayment = asyncHandler(async (req: Request, res: Response) =>
  sendOk(res, await FeePaymentsService.bounce(school(req), who(req), params(req).studentId, params(req).paymentId, body<BounceInput>(req)), "Marked as bounced")
);
export const settleAccount = asyncHandler(async (req: Request, res: Response) =>
  sendOk(res, await FeePaymentsService.settle(school(req), who(req), params(req).studentId, body<SettleInput>(req)), "Saved")
);
export const giveRefund = asyncHandler(async (req: Request, res: Response) =>
  sendCreated(res, await FeePaymentsService.refund(school(req), who(req), params(req).studentId, body<RefundInput>(req), await anyDay(req)), "Saved")
);
export const cancelRefund = asyncHandler(async (req: Request, res: Response) =>
  sendOk(res, await FeePaymentsService.cancelRefund(school(req), who(req), params(req).studentId, params(req).refundId, body<{ reason: string }>(req).reason), "Cancelled")
);
