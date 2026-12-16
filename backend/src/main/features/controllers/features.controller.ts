import { Request, Response } from "express";
import { sendOk } from "../../../utils/response";
import { asyncHandler } from "../../../utils/asyncHandler";
import { FEATURES } from "../catalog";
import { FeatureAccessService } from "../services/featureAccess.service";

export const getSchoolFeatures = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.validatedParams as { id: string };
  return sendOk(res, { features: FEATURES, ...(await FeatureAccessService.get(id)) });
});

export const setSchoolFeatures = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.validatedParams as { id: string };
  const { disabled } = req.validatedBody as { disabled: Parameters<typeof FeatureAccessService.set>[1] };
  return sendOk(res, { features: FEATURES, ...(await FeatureAccessService.set(id, disabled)) }, "Features saved");
});
