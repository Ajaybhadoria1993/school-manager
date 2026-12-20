import { Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendOk } from "../../../utils/response";
import { WhatsAppAccessService } from "../services/whatsappAccess.service";
import { adminOfSchool } from "../../tenants/services/schoolAdmin";

/** The school whose switch this is: one of the staff who was given it acts for the school itself. */
async function caller(req: Request) {
  if (!req.user?.tenantId) throw ApiError.unauthorized("Authentication required");
  if (req.user.role === "school_admin") return { tenantId: req.user.tenantId };
  return { tenantId: (await adminOfSchool(req.user.tenantId)).tenantId };
}

export const getWhatsApp = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await WhatsAppAccessService.settings((await caller(req)).tenantId));
});

export const setWhatsAppEnabled = asyncHandler(async (req: Request, res: Response) => {
  const { enabled } = req.validatedBody as { enabled: boolean };
  return sendOk(res, await WhatsAppAccessService.setEnabled((await caller(req)).tenantId, enabled), enabled ? "WhatsApp messages are on" : "WhatsApp messages are off");
});

export const allowWhatsApp = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw ApiError.unauthorized("Authentication required");
  const { id } = req.validatedParams as { id: string };
  const { allowed } = req.validatedBody as { allowed: boolean };
  const access = await WhatsAppAccessService.setAllowed(id, allowed, req.user.userId);
  return sendOk(res, access, allowed ? "WhatsApp messages turned on for this school" : "WhatsApp messages turned off for this school");
});

export const setStaffReport = asyncHandler(async (req: Request, res: Response) => {
  const input = req.validatedBody as { mobile: string | null; time: string };
  return sendOk(res, await WhatsAppAccessService.setStaffReport((await caller(req)).tenantId, input), input.mobile ? "Staff attendance report saved" : "Staff attendance report turned off");
});
