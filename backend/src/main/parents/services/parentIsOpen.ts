import { Types } from "mongoose";
import { Guardian } from "../../students/models/Guardian";
import { primaryChildOf, Student } from "../../students/models/Student";

/**
 * This signed-in parent still has a child studying at this school (2026-12-01, the owner: a child who is made inactive, the parent cannot
 * open that school). Asked on each request (middleware/auth.ts) and refresh (TokenService), so it imports the two models and nothing else.
 */
export async function parentIsOpen(tenantId: Types.ObjectId | string | null | undefined, userId: Types.ObjectId | string): Promise<boolean> {
  if (!tenantId) return false;
  const school = new Types.ObjectId(tenantId);
  const guardian = await Guardian.findOne({ tenantId: school, userId: new Types.ObjectId(userId) })
    .select("_id")
    .lean();
  return !!guardian && !!(await Student.exists({ tenantId: school, status: "active", ...primaryChildOf(guardian._id) }));
}
