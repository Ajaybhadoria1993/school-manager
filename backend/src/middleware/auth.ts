import { NextFunction, Request, Response } from "express";
import { Types } from "mongoose";
import { env } from "../config/env";
import { ApiError } from "../utils/ApiError";
import { verifyAccessToken } from "../utils/authUtils";
import { asyncHandler } from "../utils/asyncHandler";
import { User, type UserRole } from "../main/users/models/User";
import { RefreshToken } from "../main/auth/models/RefreshToken";
import { parentIsOpen } from "../main/parents/services/parentIsOpen";
import { worksOn } from "../main/staff/services/worksOn";
import { sidesOfSchool } from "../main/tenants/services/schoolSides";
import { Tenant } from "../main/tenants/models/Tenant";
import { featuresNeeded } from "../main/features/catalog";
import { FEATURE_OFF, disabledFeaturesOf } from "../main/features/services/featureAccess.service";

function bearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const [scheme, token] = header.split(" ");
  return scheme?.toLowerCase() === "bearer" && token ? token : null;
}

/**
 * Who is calling. Verifies the access token, then loads the user (and their school) from MongoDB
 * so that a disabled account, a changed role, a password reset or a suspended school takes effect
 * immediately instead of when the token expires. `req.user` is filled from the database, not from
 * the token.
 *
 * `requireApproved`: when true, a school that is not approved yet (invited, onboarding, pending,
 * rejected) is refused. That is the default for every business route, see requireAuth.
 */
async function authenticate(req: Request, requireApproved: boolean): Promise<void> {
  req.user = await userFromToken(bearerToken(req), requireApproved);
}

/**
 * The checks of `authenticate` for an access token that did not come in a header (the notification socket's handshake,
 * src/realtime/socket.ts): the same answers, so a socket is refused exactly when a request would be.
 *
 * `ignoreExpiry`: the socket's own re-check of a line that is already open. The access token it signed in with has long run out by then
 * (the app gets a new one for its requests), so only the session is asked about: closed account, suspended school, a parent with no
 * child, a signed-out or replaced session.
 */
export async function userFromToken(
  token: string | null | undefined,
  requireApproved: boolean,
  { ignoreExpiry = false }: { ignoreExpiry?: boolean } = {}
): Promise<NonNullable<Request["user"]>> {
  if (!token) throw ApiError.unauthorized("Authentication token missing", "TOKEN_MISSING");

  let payload;
  try {
    payload = verifyAccessToken(token, ignoreExpiry);
  } catch {
    throw ApiError.unauthorized("Invalid or expired session", "TOKEN_INVALID");
  }
  if (!payload.userId) throw ApiError.unauthorized("Invalid or expired session", "TOKEN_INVALID");

  const user = await User.findById(payload.userId).select("role tenantId isActive passwordChangedAt invitePending").lean();
  if (!user) throw ApiError.unauthorized("Invalid or expired session", "TOKEN_INVALID");

  if (!user.isActive) {
    throw ApiError.forbidden("Your account has been disabled. Please contact your administrator.", "ACCOUNT_DISABLED");
  }

  // Tokens issued before the last password change are dead (compared in whole seconds, like `iat`).
  if (user.passwordChangedAt && (payload.iat ?? 0) < Math.floor(user.passwordChangedAt.getTime() / 1000)) {
    throw ApiError.unauthorized("Your password was changed. Please sign in again.", "TOKEN_INVALID");
  }

  // A login whose password was taken back (Reset login) has no session until a new one is chosen, also one made in the same second.
  if (user.invitePending) throw ApiError.unauthorized("Your password was changed. Please sign in again.", "TOKEN_INVALID");

  if (user.tenantId) {
    const tenant = await Tenant.findById(user.tenantId).select("isActive approvalStatus").lean();
    if (!tenant || !tenant.isActive) {
      throw ApiError.forbidden(
        `This school account is suspended. Please contact ${env.supportEmail}.`,
        "TENANT_INACTIVE"
      );
    }
    if (requireApproved && tenant.approvalStatus !== "approved") {
      throw ApiError.forbidden("Your school has not been approved yet.", "TENANT_NOT_APPROVED", {
        approvalStatus: tenant.approvalStatus,
      });
    }
  }

  // A parent's session lasts only while a child of theirs studies at that school (2026-12-01).
  if (user.role === "parent" && !(await parentIsOpen(user.tenantId, user._id))) {
    throw ApiError.forbidden("No child of yours is studying at this school now.", "NO_ACTIVE_CHILD");
  }

  // Last, so a closed account, a suspended school or a parent with no child still hear their own reason, not just "session invalid".
  // Signing out (or a replayed refresh token, a password reset, a newer sign-in on the same device) deletes the session: its access token
  // dies with it instead of living on for its 15 minutes. A token without `sid` was made before this check existed and expires on its own.
  if (payload.sid && !(await RefreshToken.exists({ userId: user._id, family: payload.sid }))) {
    throw ApiError.unauthorized("Invalid or expired session", "TOKEN_INVALID");
  }

  return {
    userId: user._id.toString(),
    role: user.role,
    tenantId: user.tenantId ? user.tenantId.toString() : null,
  };
}

const MEDIUM_NOT_FOUND = () => ApiError.forbidden("That medium is not part of your school.", "MEDIUM_NOT_FOUND");

/**
 * Moving to another medium of the school (see MediumService): for this request every query of every module is about that side, because the
 * side is what `req.user.tenantId` now says. The school's administrator can open any of its mediums; a teacher or a staff member, the ones
 * they work in (personSides.ts).
 * Anything else is refused rather than ignored: quietly answering (or worse, writing) for the wrong medium would be the bigger harm.
 */
async function openMedium(req: Request): Promise<void> {
  const wanted = req.header("X-School-Medium");
  const user = req.user;
  if (!wanted || !user?.tenantId || wanted === user.tenantId) return;
  if (!Types.ObjectId.isValid(wanted)) throw MEDIUM_NOT_FOUND();
  const allowed =
    user.role === "school_admin"
      ? await Tenant.exists({ _id: wanted, parentTenantId: user.tenantId })
      : user.role === "parent" || user.role === "student"
        ? null
        : (await sidesOfSchool(user.tenantId)).some((side) => side.id.toString() === wanted) && (await worksOn(wanted, user.userId));
  if (!allowed) throw MEDIUM_NOT_FOUND();
  // Their own records (a staff member's role) stay on the side the login belongs to.
  user.homeTenantId = user.tenantId;
  user.tenantId = wanted;
}

/**
 * A feature the super admin switched off for the school is refused here, for every module at once (features/catalog.ts says which address
 * belongs to which feature). Parents are left as they were, but for Chat: with nobody at the school to read it, a parent must not write.
 */
async function refuseSwitchedOff(req: Request): Promise<void> {
  const user = req.user;
  if (!user?.tenantId || user.role === "super_admin") return;
  // The router's own reading of the address: `originalUrl` also carries "http://host" when the request line names the whole address.
  const needed = featuresNeeded(req.method, `${req.baseUrl}${req.path}`.replace(/^\/api\/v1/i, "")).filter((feature) => user.role !== "parent" || feature === "chat");
  if (needed.length === 0) return;
  const off = await disabledFeaturesOf(user.tenantId);
  if (needed.some((feature) => off.includes(feature))) throw FEATURE_OFF();
}

/** Default guard for business routes: signed in, account active, the school is approved, and on the medium the request names. */
export const requireAuth = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  await authenticate(req, true);
  await openMedium(req);
  await refuseSwitchedOff(req);
  next();
});

/**
 * Signed in and active, but the school may still be in setup or waiting for approval. Only for
 * routes a school needs BEFORE approval: /auth/me and the onboarding endpoints.
 */
export const requireAuthLoose = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  await authenticate(req, false);
  await refuseSwitchedOff(req);
  next();
});

/** What the caller may do. Always placed after requireAuth / requireAuthLoose. */
export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(ApiError.unauthorized("Authentication required", "TOKEN_MISSING"));
    if (!roles.includes(req.user.role)) {
      return next(ApiError.forbidden("You do not have permission to do this", "FORBIDDEN"));
    }
    next();
  };
}

export const requireSuperAdmin = requireRole("super_admin");
