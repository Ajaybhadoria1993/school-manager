import type { NextFunction, Request, Response } from "express";
import { publishChange } from "./socket";

/**
 * "Something changed" (docs/notifications.md > Live screens). After every save the school's open screens are told which module changed,
 * and read their own data again from the API. The signal carries no data, so it can never show anyone what a request would not.
 *
 * Mounted once, in front of every route, so a new module is live without doing anything.
 */

/** Modules whose saves change nothing another person's screen shows: sign-in, one's own bell, "my screen is in use" (login-activity), a message between two people (pushed to them alone), a parent's sign-in, a photo on its way. */
const QUIET_AREAS = new Set(["auth", "notifications", "chat", "parent-auth", "phone-uploads", "public", "login-activity"]);

/** POSTs that only read (a body, so an identifier or a file never sits in an address), and the drivers' positions (they have their own push). */
const QUIET_PATHS = [
  /^\/students\/guardians\/lookup$/,
  /^\/students\/import\/(read|match)$/,
  /^\/staff\/teachers\/import\/read$/,
  /^\/fees\/collection\/read$/,
  /^\/transport\/tracking\//,
];

/** A save no other screen is told about (and the History panel does not keep): its module is quiet, or it only reads. */
export const isQuietSave = (path: string): boolean => QUIET_AREAS.has(path.split("/")[1] ?? "") || QUIET_PATHS.some((quiet) => quiet.test(path));

const SOCKET_ID =/^[\w-]{10,40}$/;

/** Modules the platform team's screens show: its list of schools, their requests to change a role, what they pay. */
const PLATFORM_AREAS = new Set(["tenants", "onboarding", "role-change", "subscription", "plans"]);

/**
 * A leave asked for, taken back or answered, a child's or a grown-up's: told as `leaves` beside its module, so the count beside Leave in
 * the menu is read again for these alone, not for every register and diary the school saves.
 */
const LEAVE_PATHS = [/^\/(attendance|classroom)\/leaves\//, /^\/parent\/children\/[^/]+\/leaves(\/|$)/];

/** The school named in the address of a save the super admin makes on one: /tenants/:id/…, /plans/schools/:id/…. */
function namedSchool(path: string): string | null {
  const [, area, first, second] = path.split("/");
  if (area === "tenants") return first ?? null;
  return area === "plans" && first === "schools" ? (second ?? null) : null;
}

export function announceChanges(req: Request, res: Response, next: NextFunction): void {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return next();
  // Read now: the routers further in rewrite req.path.
  const path = req.path.replace(/\/+$/, "");
  const area = path.split("/")[1] ?? "";
  if (isQuietSave(path)) return next();

  res.on("finish", () => {
    if (res.statusCode >= 300 || !req.user) return;
    const from = req.header("x-socket-id") ?? "";
    // The super admin works on a school from outside: it is the school named in the address, or the one the controller found
    // (`res.locals.changedTenantId`), that changed.
    const changed = (res.locals.changedTenantId as string | undefined) ?? namedSchool(path);
    publishChange({
      tenantId: req.user.tenantId ?? changed,
      // The administrator's own name and mobile are on the platform's pages too.
      platform: PLATFORM_AREAS.has(area) || (area === "profile" && req.user.role === "school_admin"),
      area,
      // Or what the controller says it changed beside its own module (an accepted request writes the marks it asks for).
      also: LEAVE_PATHS.some((leave) => leave.test(path)) ? "leaves" : (res.locals.alsoChanged as string | undefined),
      by: SOCKET_ID.test(from) ? from : null,
    });
  });
  next();
}
