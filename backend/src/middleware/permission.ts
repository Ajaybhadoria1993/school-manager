import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ApiError } from "../utils/ApiError";
import { asyncHandler } from "../utils/asyncHandler";
import type { AccessTokenPayload } from "../utils/authUtils";
import { FULL_ACCESS_ROLES } from "../main/permissions/constants";
import { PermissionService, type Access } from "../main/permissions/services/permission.service";

const FORBIDDEN = () => ApiError.forbidden("You do not have permission to do this", "FORBIDDEN");

/** What the signed-in person may do, read once per request and kept on it (`permissions`, and which of them work on the whole school). */
export async function loadAccess(user: AccessTokenPayload): Promise<Access> {
  if (!user.permissions || !user.schoolPermissions) {
    const access = await PermissionService.accessOf(user);
    user.permissions = access.permissions;
    user.schoolPermissions = access.schoolPermissions;
  }
  return { permissions: user.permissions, schoolPermissions: user.schoolPermissions };
}

/** Whether the caller may do this on the whole school: the school admin and the principal always, anyone else when it was given to them. */
export async function maySchool(user: AccessTokenPayload, key: string): Promise<boolean> {
  return FULL_ACCESS_ROLES.includes(user.role) || (await loadAccess(user)).schoolPermissions.includes(key);
}

/**
 * What the caller may do, by the school's own Permissions (the page of that name): the school admin and the principal always; anyone else
 * when their kind of person has ANY of the keys given. Always placed after requireAuth. The list is read once per request.
 */
export function requirePermission(...keys: string[]) {
  return asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
    const user = req.user;
    if (!user) throw ApiError.unauthorized("Authentication required", "TOKEN_MISSING");
    if (FULL_ACCESS_ROLES.includes(user.role)) return next();
    const { permissions } = await loadAccess(user);
    if (!keys.some((k) => permissions.includes(k))) throw FORBIDDEN();
    next();
  });
}

/** Anyone of these roles (as before permissions), or whoever the school gave ANY of the permissions. */
export function requireRoleOrPermission(roles: readonly string[], ...keys: string[]) {
  const allowed = requirePermission(...keys);
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.user && roles.includes(req.user.role)) return next();
    allowed(req, res, next);
  };
}

/**
 * Lets the request through when ANY of the checks above lets it (each is a middleware that answers next() or next(error)); when none does, the last refusal is the
 * answer. For a route that two kinds of people use for different reasons: the school's staff by a permission, a teacher by their class.
 */
export function requireAny(...checks: RequestHandler[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    let refusal: unknown;
    for (const check of checks) {
      const outcome = await new Promise<unknown>((resolve) => check(req, res, (err?: unknown) => resolve(err ?? null)));
      if (outcome === null) return next();
      refusal = outcome;
    }
    next(refusal);
  };
}

/** Every one of the checks, in order: the first refusal is the answer. */
export function requireAll(...checks: RequestHandler[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const run = (index: number): void => {
      if (index === checks.length) return next();
      checks[index](req, res, (err?: unknown) => (err ? next(err) : run(index + 1)));
    };
    run(0);
  };
}

/** A check only for the requests that `when` picks out (a form with a certain box ticked); every other request passes. */
export function requireWhen(when: (req: Request) => boolean, check: RequestHandler) {
  return (req: Request, res: Response, next: NextFunction) => (when(req) ? check(req, res, next) : next());
}

/** The school's subscription: its administrator, and whoever of the people who run the school was given it (not by full access alone). */
export const requireSubscriber = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const user = req.user;
  if (!user) throw ApiError.unauthorized("Authentication required", "TOKEN_MISSING");
  if (!(await PermissionService.maySubscribe(user))) throw FORBIDDEN();
  next();
});

/** The fees that came from the session before for single students: the school admin, and whoever the admin chose by name (not by full access alone). */
export const requireFeeConfirmer = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const user = req.user;
  if (!user) throw ApiError.unauthorized("Authentication required", "TOKEN_MISSING");
  if (!(await PermissionService.mayConfirmFees(user))) throw FORBIDDEN();
  next();
});

/**
 * Like requirePermission, for a page about the WHOLE school (every class's attendance, the list of exams): a teacher or a parent is not let in
 * by their kind's list, because what they may do is about their own classes or children (and has its own route). A teacher who is also on the
 * staff (a Coordinator who takes a class) is let in by what their staff role's list gives (2026-11-26).
 */
export function requireSchoolPermission(...keys: string[]) {
  return asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
    const user = req.user;
    if (!user) throw ApiError.unauthorized("Authentication required", "TOKEN_MISSING");
    if (FULL_ACCESS_ROLES.includes(user.role)) return next();
    const { schoolPermissions } = await loadAccess(user);
    if (!keys.some((k) => schoolPermissions.includes(k))) throw FORBIDDEN();
    next();
  });
}

/**
 * For what only the school admin does by right, and gives to others on the Permissions page (2026-12-22, the owner: "school admin hi top, vo jisko de wahi kare"):
 * approving the promotion list. The principal is not let in by full access here; the school admin, or someone ticked for the key on a school page (a staff
 * member, or a teacher who is also on the staff), is.
 */
export function requireAdminOrGranted(...keys: string[]) {
  return asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
    const user = req.user;
    if (!user) throw ApiError.unauthorized("Authentication required", "TOKEN_MISSING");
    if (!(await isAdminOrGranted(user, ...keys))) throw FORBIDDEN();
    next();
  });
}

/** The same question for a service, where it depends on the record (cancelling a promotion list that is approved already). */
export async function isAdminOrGranted(user: AccessTokenPayload, ...keys: string[]): Promise<boolean> {
  if (user.role === "school_admin") return true;
  if (user.role === "principal") return false;
  const { schoolPermissions } = await loadAccess(user);
  return keys.some((k) => schoolPermissions.includes(k));
}

/**
 * Student pickup: the school admin and the principal see the register and record pickups themselves (2026-12-27, the owner: "admin side
 * bhi rakho"; before, they only read the register), and give the pickup permissions to whoever should record them at the gate.
 */
export function requirePickupPermission(...keys: string[]) {
  return asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
    const user = req.user;
    if (!user) throw ApiError.unauthorized("Authentication required", "TOKEN_MISSING");
    if (FULL_ACCESS_ROLES.includes(user.role)) return next();
    const { schoolPermissions } = await loadAccess(user);
    if (!keys.some((key) => schoolPermissions.includes(key))) throw FORBIDDEN();
    next();
  });
}
