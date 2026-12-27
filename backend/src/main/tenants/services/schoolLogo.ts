import { Types } from "mongoose";
import { fileBytes } from "../../storage/storedFiles";
import { SchoolLogo } from "../models/SchoolLogo";
import { Tenant } from "../models/Tenant";

/** The school's logo for a paper (another medium shows the school's one logo). A WebP cannot be drawn on a PDF, so it is left out. */
export async function logoForPdf(school: Types.ObjectId): Promise<Buffer | undefined> {
  const tenant = await Tenant.findById(school).select("parentTenantId").lean();
  const logo = await SchoolLogo.findOne({ tenantId: tenant?.parentTenantId ?? school }).select("data storageKey contentType").lean();
  return logo && /^image\/(png|jpeg)$/.test(logo.contentType) ? fileBytes(logo.storageKey, logo.data) : undefined;
}
