import { Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendOk } from "../../../utils/response";
import { OnboardingService } from "../services/onboarding.service";
import { adminOfSchool } from "../../tenants/services/schoolAdmin";
import type { AddBranchInput, BranchPlaceInput, ProfileInput } from "../schemas/onboarding.schemas";

/**
 * The caller's own school, taken from the signed-in user, never from the request. For one of the staff who was given its details, the school
 * itself (not the board or branch their login is on), and the administrator is the school's, not them.
 */
async function caller(req: Request) {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  if (req.user.role === "school_admin") return { userId: req.user.userId, tenantId: req.user.tenantId };
  return adminOfSchool(req.user.tenantId);
}

export const getOnboarding = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await OnboardingService.getState(await caller(req)));
});

export const saveStep = asyncHandler(async (req: Request, res: Response) => {
  const { step } = req.validatedParams as { step: number };
  return sendOk(res, await OnboardingService.saveStep(await caller(req), step, req.body), "Saved");
});

export const updateSchoolProfile = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await OnboardingService.updateSchoolProfile(await caller(req), req.validatedBody as ProfileInput), "School details saved");
});

export const updateBranch = asyncHandler(async (req: Request, res: Response) => {
  const { key } = req.validatedParams as { key: string };
  return sendOk(res, await OnboardingService.updateBranch(await caller(req), key, req.validatedBody as BranchPlaceInput), "Branch details saved");
});

export const addBranch = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await OnboardingService.addBranch(await caller(req), req.validatedBody as AddBranchInput), "Branch added");
});

export const saveLogo = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await OnboardingService.saveLogo(await caller(req), req.file?.buffer), "Saved");
});

export const removeLogo = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await OnboardingService.removeLogo(await caller(req)), "Removed");
});

export const submitOnboarding = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await OnboardingService.submit(await caller(req)), "Submitted for approval");
});
