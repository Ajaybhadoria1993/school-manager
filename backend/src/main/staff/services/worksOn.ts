import { Types } from "mongoose";
import { StaffMember } from "../models/StaffMember";
import { Teacher } from "../models/Teacher";

/**
 * Whether this login works on this side of the school: an active Teacher or StaffMember record there. A file of its own with models only,
 * because the sign-in middleware asks it, and so must not drag the login and mail services into everything that checks a request.
 */
export async function worksOn(tenantId: string | Types.ObjectId, userId: string | Types.ObjectId): Promise<boolean> {
  if (!Types.ObjectId.isValid(String(userId))) return false;
  const where = { tenantId: new Types.ObjectId(String(tenantId)), userId: new Types.ObjectId(String(userId)) };
  return !!(await Teacher.exists({ ...where, isActive: true })) || !!(await StaffMember.exists({ ...where, status: "active" }));
}
