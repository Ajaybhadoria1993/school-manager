import { NextFunction, Request, Response } from "express";
import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { Tenant } from "../../tenants/models/Tenant";
import { FEATURE_KEYS, type FeatureKey } from "../catalog";

export const FEATURE_OFF = () => ApiError.forbidden("This feature is turned off for your school. Please contact EduCentrex.", "FEATURE_DISABLED");

const known = (keys: readonly string[] | null | undefined): FeatureKey[] => FEATURE_KEYS.filter((key) => keys?.includes(key));
/** Off by the super admin's switch, or by the school's plan (a Basic plan without the add-on). */
const offOf = (school: { disabledFeatures?: string[]; planDisabledFeatures?: string[] } | null | undefined) =>
  known([...(school?.disabledFeatures ?? []), ...(school?.planDisabledFeatures ?? [])]);

/** The switches live on the school's own record: every medium and branch of a school goes by it. */
export async function disabledFeaturesOf(tenantId: string | Types.ObjectId): Promise<FeatureKey[]> {
  const record = await Tenant.findById(tenantId).select("parentTenantId disabledFeatures planDisabledFeatures").lean();
  if (!record?.parentTenantId) return offOf(record);
  const root = await Tenant.findById(record.parentTenantId).select("disabledFeatures planDisabledFeatures").lean();
  return offOf(root);
}

export async function isFeatureOff(tenantId: string | Types.ObjectId, feature: FeatureKey): Promise<boolean> {
  return (await disabledFeaturesOf(tenantId)).includes(feature);
}

/**
 * For an upload that shares its address with a plain save (the class diary, an exam's chapters, a pickup): refused only when the request
 * carries files. Placed after the upload middleware.
 */
export const refuseFilesWhenOff = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const files = req.files;
  const carried = !!req.file || (Array.isArray(files) ? files.length > 0 : Object.values(files ?? {}).some((list) => list.length > 0));
  if (carried && req.user?.tenantId && req.user.role !== "parent" && (await isFeatureOff(req.user.tenantId, "photoUpload"))) throw FEATURE_OFF();
  next();
});

export class FeatureAccessService {
  private static async school(tenantId: string) {
    const school = await Tenant.findById(tenantId).select("parentTenantId approvalStatus disabledFeatures").lean();
    if (!school || school.parentTenantId) throw ApiError.notFound("School not found", "NOT_FOUND");
    return school;
  }

  static async get(tenantId: string) {
    const school = await FeatureAccessService.school(tenantId);
    return { disabled: known(school.disabledFeatures) };
  }

  /** The super admin sets which features of an approved school are off. */
  static async set(tenantId: string, disabled: FeatureKey[]) {
    const school = await FeatureAccessService.school(tenantId);
    if (school.approvalStatus !== "approved") throw ApiError.conflict("Features can be changed only for an approved school.", "INVALID_STATE");
    const keys = known(disabled);
    await Tenant.updateOne({ _id: tenantId }, { $set: { disabledFeatures: keys } });
    return { disabled: keys };
  }
}
