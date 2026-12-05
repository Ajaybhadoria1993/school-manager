import { Types } from "mongoose";
import { sidesOfSchool, type SchoolSide } from "../../tenants/services/schoolSides";
import { User } from "../../users/models/User";
import { TeacherLogin } from "./teacherLogin.service";
import { worksOn } from "./worksOn";

/**
 * One person who works on more than one side of the school (a medium, a board or a branch), docs/mediums.md: one login, and on each side a
 * record of their own, a Teacher or a StaffMember. A person works on a side while they have an active one there (worksOn.ts).
 */

/** The other sides of the school this login works on. */
export async function otherSidesWorked(tenantId: string, userId: Types.ObjectId): Promise<SchoolSide[]> {
  const others = (await sidesOfSchool(tenantId)).filter((side) => side.id.toString() !== tenantId);
  const found = await Promise.all(others.map(async (side) => ((await worksOn(side.id, userId)) ? side : null)));
  return found.filter((side): side is SchoolSide => side !== null);
}

/**
 * After a person leaves, or comes back, on one side. Coming back opens the login. Leaving closes it only when they work on no other side; if
 * they still do, the login stays open, and if it belonged to the side they left it moves to one where they still work.
 */
export async function loginFollows(tenantId: string, userId: Types.ObjectId, isActive: boolean): Promise<void> {
  if (isActive) return TeacherLogin.setActive(userId, true);
  const remaining = await otherSidesWorked(tenantId, userId);
  if (remaining.length === 0) return TeacherLogin.setActive(userId, false);
  await User.updateOne({ _id: userId, tenantId: new Types.ObjectId(tenantId) }, { $set: { tenantId: remaining[0].id } });
}
