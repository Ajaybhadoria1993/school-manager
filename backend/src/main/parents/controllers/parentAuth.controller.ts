import { Request, Response } from "express";
import { asyncHandler } from "../../../utils/asyncHandler";
import type { Platform } from "../../../utils/authUtils";
import { sendOk } from "../../../utils/response";
import type { SessionMeta } from "../../auth/services/token.service";
import type { SelectSchoolInput, SendOtpInput, VerifyOtpInput } from "../schemas/parentAuth.schemas";
import { ParentAuthService } from "../services/parentAuth.service";

const sessionMeta = (req: Request, platform: Platform): SessionMeta => ({ platform, userAgent: req.headers["user-agent"], ipAddress: req.ip });

export const sendOtp = asyncHandler(async (req: Request, res: Response) => {
  const { mobile } = req.validatedBody as SendOtpInput;
  return sendOk(res, await ParentAuthService.sendCode(mobile), "If this number is registered with a school, a code is sent on WhatsApp");
});

export const resendOtp = asyncHandler(async (req: Request, res: Response) => {
  const { mobile } = req.validatedBody as SendOtpInput;
  return sendOk(res, await ParentAuthService.sendCode(mobile, { again: true }), "If this number is registered with a school, a new code is sent on WhatsApp");
});

export const verifyOtp = asyncHandler(async (req: Request, res: Response) => {
  const { mobile, otp, device } = req.validatedBody as VerifyOtpInput;
  return sendOk(res, await ParentAuthService.verify(mobile, otp, sessionMeta(req, device)));
});

export const selectSchool = asyncHandler(async (req: Request, res: Response) => {
  const { selectionToken, tenantId, device } = req.validatedBody as SelectSchoolInput;
  return sendOk(res, await ParentAuthService.selectSchool(selectionToken, tenantId, sessionMeta(req, device)));
});
