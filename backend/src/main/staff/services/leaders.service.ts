import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { FULL_ACCESS_ROLES, PERMISSION_GROUPS, permissionsFor } from "../../permissions/constants";
import { PermissionService, withImplied } from "../../permissions/services/permission.service";
import { User } from "../../users/models/User";
import { LEADER_ROLES, POST_OF_DESIGNATION, RANK_OF_ROLE, STAFF_MEMBER_ROLES, type AccessMode } from "../constants";
import { StaffMember, type IStaffMember } from "../models/StaffMember";

/** The person signed in who is adding or changing (`req.user`). */
export interface Actor {
  userId: string;
  role: string;
  tenantId: string | null;
  homeTenantId?: string;
}
export type LeaderAccessDto = ({ full: true } | { full: false; permissions: string[] }) & { subscription?: true };
export interface LeaderAccessInput {
  full: boolean;
  permissions?: string[];
  /** The school's subscription, asked by itself; left out, what they have stays. */
  subscription?: boolean;
}
export interface LeaderAccess {
  accessMode: AccessMode;
  permissions: string[];
  /** Undefined: what they have stays. */
  canSubscribe?: boolean;
}

/** Where the actor stands: their place (null: not one of the people who run the school), whether they may do everything, and their list. */
interface Standing {
  rank: number | null;
  full: boolean;
  keys: Set<string>;
  subscription: boolean;
}

const ABOVE = (message: string) => ApiError.forbidden(message, "ROLE_ABOVE_YOU");
const MORE = (message: string) => ApiError.forbidden(message, "ACCESS_MORE_THAN_YOURS");

/**
 * Switching one of the Staff list off or on (staff.status), and making one a teacher or stopping them (staff.teaching), are the main admin's
 * and whoever was given the box (2026-12-20, the owner), from the Staff page and from the Teacher page alike. Nobody does it to their own
 * record, and the people who run the school are switched off and on by the main admin alone (Directors never switch each other off).
 * No actor (a script, a change that follows one already allowed): nothing to judge.
 */
export async function assertMaySwitch(actor: Actor | undefined, member: { role: string; userId?: Types.ObjectId | null }, key: "staff.status" | "staff.teaching"): Promise<void> {
  if (!actor || actor.role === "school_admin") return;
  if (key === "staff.status" && LEADER_ROLES.includes(member.role)) throw ApiError.forbidden("Only the school's main admin can make them inactive or active.", "ONLY_ADMIN");
  if (member.userId && String(member.userId) === actor.userId) throw ApiError.forbidden("You cannot do this to your own record.", "PERMISSION_DENIED");
  if (FULL_ACCESS_ROLES.includes(actor.role) || (await PermissionService.accessOf(actor)).schoolPermissions.includes(key)) return;
  const what = key === "staff.status" ? "make staff inactive or active" : "make staff teachers or stop them teaching";
  throw ApiError.forbidden(`You have not been given the permission to ${what}.`, "PERMISSION_DENIED");
}

/**
 * Who may add and change the people who run the school (Owner > Chairman > Director > Principal > Vice principal), and what they may give
 * them. The main admin, whatever their post, or someone above; never more than they have themselves. Everyone else's staff records are as
 * the Permissions say.
 */
export class Leaders {
  private static async standing(actor: Actor): Promise<Standing> {
    const full = actor.role === "school_admin" || actor.role === "principal";
    const keys = new Set(full ? permissionsFor("staff") : (await PermissionService.accessOf(actor)).schoolPermissions);
    // The main admin is above every post, their own too.
    if (actor.role === "school_admin") return { rank: -1, full, keys, subscription: true };
    const home = actor.homeTenantId ?? actor.tenantId;
    const member = home ? await StaffMember.findOne({ tenantId: new Types.ObjectId(home), userId: new Types.ObjectId(actor.userId) }).select("role canSubscribe").lean() : null;
    return { rank: RANK_OF_ROLE[member?.role ?? ""] ?? null, full, keys, subscription: !!member?.canSubscribe };
  }

  private static below(standing: Standing, role: string): boolean {
    return standing.rank !== null && standing.rank < RANK_OF_ROLE[role];
  }

  /**
   * Changing, giving a login to or removing a leader: only from above, and only one whose access is not more than the actor's own. No actor
   * (a person's own details, a script): nothing to judge.
   */
  static async assertMayManage(actor: Actor | undefined, target: Pick<IStaffMember, "name" | "role" | "accessMode" | "permissions" | "canSubscribe">): Promise<void> {
    if (!actor || !LEADER_ROLES.includes(target.role)) return;
    const standing = await Leaders.standing(actor);
    if (!Leaders.below(standing, target.role)) throw ABOVE(`Only someone above ${target.name} can change them.`);
    if (target.canSubscribe && !standing.subscription) throw MORE(`${target.name} can do more than you, so you cannot change them.`);
    if (standing.full) return;
    const theirs = target.accessMode === "chosen" ? target.permissions : null;
    if (!theirs || theirs.some((k) => !standing.keys.has(k))) throw MORE(`${target.name} can do more than you, so you cannot change them.`);
  }

  /**
   * The choice to keep for a person given this role: null for a role that is not a leader's, and when nobody chose (the usual of the role).
   * Refused for a role the actor is not above, and for more access than the actor has.
   */
  static async accessFor(actor: Actor | undefined, role: string, input: LeaderAccessInput | undefined): Promise<LeaderAccess | null> {
    if (!LEADER_ROLES.includes(role)) return null;
    const standing = actor ? await Leaders.standing(actor) : null;
    if (standing) {
      const label = STAFF_MEMBER_ROLES.find((r) => r.key === role)!.label;
      if (!Leaders.below(standing, role)) throw ABOVE(`Only someone above ${/^[AEIOU]/.test(label) ? "an" : "a"} ${label} can add one.`);
      if (!standing.full && !input) throw MORE("Choose what they can do.");
    }
    if (!input) return null;
    if (input.subscription && standing && !standing.subscription) throw MORE("You cannot see the subscription yourself, so you cannot give it.");
    // Only someone who has it changes it.
    const canSubscribe = !standing || standing.subscription ? input.subscription : undefined;
    if (input.full) {
      if (standing && !standing.full) throw MORE("You do not have full access yourself, so you cannot give it.");
      return { accessMode: "full", permissions: [], canSubscribe };
    }
    const offered = new Set(permissionsFor("staff"));
    const asked = input.permissions ?? [];
    if (asked.some((k) => !offered.has(k))) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "access", message: "Choose from the list" }]);
    const permissions = withImplied(asked);
    if (standing && !standing.full && permissions.some((k) => !standing.keys.has(k))) throw MORE("You can give only what you can do yourself.");
    return { accessMode: "chosen", permissions, canSubscribe };
  }

  /**
   * For the Add staff form: the leaders' roles the actor may add, the boxes they may give, and whether they may give everything. For the main
   * admin also their own post, and which roles are above it (the form asks before adding one).
   */
  static async options(actor: Actor) {
    const standing = await Leaders.standing(actor);
    const offered = new Set(permissionsFor("staff"));
    const admin = actor.role === "school_admin" ? await User.findById(actor.userId).select("designation").lean() : null;
    const post = admin ? POST_OF_DESIGNATION[admin.designation ?? ""] : undefined;
    const roles = STAFF_MEMBER_ROLES.filter((r) => LEADER_ROLES.includes(r.key) && Leaders.below(standing, r.key)).map((r) => ({
      key: r.key,
      label: r.label,
      above: !!post && RANK_OF_ROLE[r.key] < RANK_OF_ROLE[post],
    }));
    const groups = roles.length
      ? PERMISSION_GROUPS.map((g) => ({ key: g.key, label: g.label, items: g.items.filter((i) => offered.has(i.key) && standing.keys.has(i.key)).map((i) => ({ key: i.key, label: i.label })) })).filter((g) => g.items.length > 0)
      : [];
    // What a Vice principal nobody chose for can do now, so changing one starts from it.
    const vicePrincipal = actor.tenantId ? (await PermissionService.keysFor(actor.tenantId, "vice_principal")).keys : [];
    return { roles, groups, full: standing.full, subscription: roles.length > 0 && standing.subscription, vicePrincipal, adminPost: post ? admin!.designation! : null };
  }
}
