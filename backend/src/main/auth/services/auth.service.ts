import { Types } from "mongoose";
import { numberedTitle } from "../../staff/services/leaderPosts";
import { worksOn } from "../../staff/services/worksOn";
import { sidesOfSchool } from "../../tenants/services/schoolSides";
import { env } from "../../../config/env";
import { ApiError } from "../../../utils/ApiError";
import { comparePassword, getDummyHash } from "../../../utils/authUtils";
import { User, toPublicUser, type PublicUser } from "../../users/models/User";
import { ChangeRequestService } from "../../requests/services/changeRequest.service";
import { PermissionService } from "../../permissions/services/permission.service";
import { MediumService } from "../../tenants/services/medium.service";
import { SubscriptionService } from "../../subscription/services/subscription.service";
import { loadTenantState, type TenantState } from "../../tenants/services/tenantState";
import { TokenService, type SessionMeta } from "./token.service";
import { LoginActivityService } from "../../loginActivity/services/loginActivity.service";
import { SchoolLogs } from "../../monitoring/services/schoolLog.service";

/** The school of a session. Its administrator, and a teacher or staff member who works in more than one medium, are also told the mediums they can move between. */
async function sessionTenant(user: { _id: { toString(): string }; tenantId?: Parameters<typeof loadTenantState>[0]; role: string }): Promise<TenantState | null> {
  const tenant = await loadTenantState(user.tenantId);
  if (!tenant) return tenant;
  if (user.role === "parent" || user.role === "student") return tenant;
  // Whoever pays for the software is told where the subscription stands: the administrator, and a leader given it.
  const pays = await PermissionService.maySubscribe({ userId: user._id.toString(), role: user.role, tenantId: tenant.id });
  const [mediums, subscription] = await Promise.all([
    user.role === "school_admin" ? MediumService.forSession(tenant.id) : MediumService.forPerson(tenant.id, user._id.toString()),
    pays && tenant.approvalStatus === "approved" ? SubscriptionService.forSession(tenant.id) : null,
  ]);
  return { ...tenant, mediums, ...(subscription ? { subscription } : {}) };
}

/**
 * What login, reset-password and accept-invite return: the user, their school (null for the
 * super admin) and a fresh token pair.
 */
export interface SessionPayload {
  user: PublicUser;
  tenant: TenantState | null;
  accessToken: string;
  refreshToken: string;
  /** Alias of accessToken, kept for simple clients. */
  token: string;
}

type SessionUser = Parameters<typeof toPublicUser>[0];

const TENANT_INACTIVE = () =>
  ApiError.forbidden(`This school account is suspended. Please contact ${env.supportEmail}.`, "TENANT_INACTIVE");

/** A suspended school cannot sign in. (A school still waiting for approval can: it must reach onboarding.) */
export async function assertTenantActive(tenantId: Parameters<typeof loadTenantState>[0]): Promise<void> {
  if (!tenantId) return;
  const tenant = await loadTenantState(tenantId);
  if (!tenant || !tenant.isActive) throw TENANT_INACTIVE();
}

/**
 * The person as a session shows them: with what they may do. `side`: the medium or branch their tab has open, so the menu follows the posts
 * they hold THERE (a class teacher on one board need not be one on the other); a side they do not work on is ignored.
 */
async function sessionUser(user: SessionUser, side?: string): Promise<PublicUser> {
  const base = toPublicUser(user);
  const open = side && base.tenantId && side !== base.tenantId && Types.ObjectId.isValid(side) && (await sidesOfSchool(base.tenantId)).some((s) => s.id.toString() === side) && (await worksOn(side, base.id)) ? side : null;
  const access = await PermissionService.accessOf({ userId: base.id, role: base.role, tenantId: open ?? base.tenantId, ...(open ? { homeTenantId: base.tenantId! } : {}) });
  // A post held on the first side is not one here.
  const decidesRequests = await ChangeRequestService.mayDecide(open ?? base.tenantId, { userId: base.id, role: base.role });
  // "Director 2 of 3" when the school has more than one of this person's post.
  const title = base.tenantId && !["parent", "student"].includes(base.role) ? await numberedTitle(base.tenantId, base.id) : null;
  return { ...base, ...(title ? { roleLabel: title } : {}), holdsClass: undefined, ...access, ...(decidesRequests ? { decidesRequests } : {}) };
}

export async function buildSession(user: SessionUser, meta: SessionMeta): Promise<SessionPayload> {
  const [{ accessToken, refreshToken }, tenant] = await Promise.all([
    TokenService.issueTokenPair(user, meta),
    sessionTenant(user),
  ]);
  await LoginActivityService.signedIn(user, meta.platform);
  return { user: await sessionUser(user), tenant, accessToken, refreshToken, token: accessToken };
}

export class AuthService {
  /** `identifier` is an email or a username, already trimmed and lower-cased (an email has the @, a username never can). */
  static async login(identifier: string, password: string, meta: SessionMeta): Promise<SessionPayload> {
    const user = await User.findOne(identifier.includes("@") ? { email: identifier } : { username: identifier });

    // Unknown email or username and wrong password must be indistinguishable (same message, similar timing).
    const passwordOk = await comparePassword(password, user ? user.passwordHash : await getDummyHash());
    // A login whose invitation is still pending has no password yet (only a random one nobody knows): it never opens, and says no more than a wrong password.
    // Parents have no password sign-in (2026-12-01): their mobile app signs them in by a code (ParentAuthService), so an old parent username opens nothing.
    if (!user || !passwordOk || user.invitePending || user.role === "parent") {
      // A wrong password on a real account is kept for its school (School health shows many in a day). Not awaited: the answer and its timing
      // stay the same as for an unknown account.
      if (user && !passwordOk && !user.invitePending && user.role !== "parent") {
        void SchoolLogs.record({ tenantId: user.tenantId, kind: "activity", source: "login", message: "Wrong password", detail: `${user.role}: ${user.email ?? user.username ?? user._id.toString()}` });
      }
      throw ApiError.unauthorized("Invalid email/username or password");
    }

    if (!user.isActive) {
      throw ApiError.forbidden("Your account has been disabled. Please contact your administrator.", "ACCOUNT_DISABLED");
    }

    await assertTenantActive(user.tenantId);

    await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
    return buildSession(user, meta);
  }

  static async refresh(refreshToken: string, meta: SessionMeta) {
    const pair = await TokenService.rotate(refreshToken, meta);
    return { ...pair, token: pair.accessToken };
  }

  static logout(refreshToken: string): Promise<void> {
    return TokenService.revoke(refreshToken);
  }

  static async me(userId: string, side?: string): Promise<{ user: PublicUser; tenant: TenantState | null }> {
    const user = await User.findById(userId);
    if (!user) throw ApiError.unauthorized("User not found");
    return { user: await sessionUser(user, side), tenant: await sessionTenant(user) };
  }
}
