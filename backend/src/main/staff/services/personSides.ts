import { Types } from "mongoose";
import { sidesOfSchool, type SchoolSide } from "../../tenants/services/schoolSides";
import { User } from "../../users/models/User";
import { StaffMember } from "../models/StaffMember";
import { Teacher } from "../models/Teacher";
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

/** For many logins at once, the names of the other sides each still works on; one who works on none is not in the answer. */
export async function otherSidesWorkedBy(tenantId: string, userIds: Types.ObjectId[]): Promise<Map<string, string[]>> {
  const found = new Map<string, string[]>();
  if (userIds.length === 0) return found;
  for (const side of (await sidesOfSchool(tenantId)).filter((s) => s.id.toString() !== tenantId)) {
    const [teachers, staff] = await Promise.all([
      Teacher.find({ tenantId: side.id, userId: { $in: userIds }, isActive: true }).select("userId").lean(),
      StaffMember.find({ tenantId: side.id, userId: { $in: userIds }, status: "active" }).select("userId").lean(),
    ]);
    for (const id of new Set([...teachers, ...staff].map((p) => String(p.userId)))) found.set(id, [...(found.get(id) ?? []), side.label]);
  }
  return found;
}

/**
 * After a person leaves, or comes back, on one side. Coming back opens the login. Leaving closes it only when they work on no other side; if
 * they still do, the login stays open, and if it belonged to the side they left it moves to one where they still work.
 */
export async function loginFollows(tenantId: string, userId: Types.ObjectId, isActive: boolean): Promise<void> {
  if (isActive) {
    // Back on one side only, after leaving them all: a login that belongs to a side they no longer work on moves here, or it would open there.
    const login = await User.findById(userId).select("tenantId role").lean();
    if (login?.tenantId && login.role !== "school_admin" && login.tenantId.toString() !== tenantId && !(await worksOn(login.tenantId, userId))) {
      await User.updateOne({ _id: userId }, { $set: { tenantId: new Types.ObjectId(tenantId) } });
    }
    return TeacherLogin.setActive(userId, true);
  }
  const remaining = await otherSidesWorked(tenantId, userId);
  if (remaining.length === 0) return TeacherLogin.setActive(userId, false);
  await User.updateOne({ _id: userId, tenantId: new Types.ObjectId(tenantId) }, { $set: { tenantId: remaining[0].id } });
}
