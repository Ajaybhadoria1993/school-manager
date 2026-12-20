import { Types } from "mongoose";
import { ALL_TENANTS } from "../../tenants/plugins/tenantScope";
import { recordsOfSchool } from "../../tenants/services/schoolSides";
import { User } from "../../users/models/User";
import { LEADER_ROLES, POST_OF_DESIGNATION, staffRoleLabel } from "../constants";
import { StaffMember } from "../models/StaffMember";

/** "Director 2 of 3": a person's number among those who hold the same post. */
export interface PostNumber {
  post: string;
  n: number;
  of: number;
}

/**
 * The numbers of the people who run a school when more than one holds a post (2026-12-20, the owner), by staff member id and by login id. The
 * main admin is counted and comes first, the others in the order they were added; somebody inactive is not counted. Every board and branch of
 * the school is one school here, and a person who works on two is one person.
 */
export async function postNumbers(tenantId: string | Types.ObjectId): Promise<Map<string, PostNumber>> {
  const school = await recordsOfSchool(tenantId);
  const [admins, members] = await Promise.all([
    User.find({ tenantId: { $in: school }, role: "school_admin" }).select("designation").lean(),
    StaffMember.find({ tenantId: { $in: school }, role: { $in: LEADER_ROLES }, status: { $ne: "inactive" } })
      .sort({ createdAt: 1, _id: 1 })
      .select("role userId")
      .setOptions(ALL_TENANTS)
      .lean(),
  ]);
  const holders = new Map<string, string[][]>();
  const add = (post: string, ids: string[]) => holders.set(post, [...(holders.get(post) ?? []), ids]);
  for (const admin of admins) {
    const post = POST_OF_DESIGNATION[admin.designation ?? ""];
    if (post) add(post, [admin._id.toString()]);
  }
  const seen = new Map<string, string[]>();
  for (const member of members) {
    const login = member.userId?.toString();
    const same = login ? seen.get(login) : undefined;
    if (same) {
      same.push(member._id.toString());
      continue;
    }
    const ids = [member._id.toString(), ...(login ? [login] : [])];
    if (login) seen.set(login, ids);
    add(member.role, ids);
  }
  const numbers = new Map<string, PostNumber>();
  for (const [post, people] of holders) {
    if (people.length < 2) continue;
    people.forEach((ids, i) => ids.forEach((id) => numbers.set(id, { post, n: i + 1, of: people.length })));
  }
  return numbers;
}

/** The title with its number, for a session or a profile: null when the person holds no post others share. */
export async function numberedTitle(tenantId: string | Types.ObjectId, userId: string): Promise<string | null> {
  const mine = (await postNumbers(tenantId)).get(userId);
  return mine ? `${staffRoleLabel(mine.post)} ${mine.n} of ${mine.of}` : null;
}
