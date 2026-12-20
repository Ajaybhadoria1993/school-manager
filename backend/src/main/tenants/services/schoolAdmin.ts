import { ApiError } from "../../../utils/ApiError";
import { User } from "../../users/models/User";
import { Tenant } from "../models/Tenant";

/**
 * The school itself and its administrator, from the board or branch a person's login is on: for one of the staff who was given the school's
 * details or its WhatsApp messages (they act for the school, not as themselves).
 */
export async function adminOfSchool(tenantId: string): Promise<{ userId: string; tenantId: string }> {
  const side = await Tenant.findById(tenantId).select("parentTenantId approvalStatus").lean();
  const root = side?.parentTenantId?.toString() ?? tenantId;
  const admin = await User.findOne({ tenantId: root, role: "school_admin" }).select("_id").lean();
  if (!admin) throw ApiError.notFound("School not found", "NOT_FOUND");
  return { userId: admin._id.toString(), tenantId: root };
}
