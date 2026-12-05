import type { NextFunction, Request, Response } from "express";
import { publishChange } from "./socket";

/**
 * "Something changed" (docs/notifications.md > Live screens). After every save the school's open screens are told which module changed,
 * and read their own data again from the API. The signal carries no data, so it can never show anyone what a request would not.
 *
 * Mounted once, in front of every route, so a new module is live without doing anything.
 */

/** Modules whose saves change nothing another person's screen shows: sign-in, one's own bell, a message between two people (pushed to them alone), a parent's sign-in, a photo on its way. */
const QUIET_AREAS = new Set(["auth", "notifications", "chat", "parent-auth", "phone-uploads", "public"]);

/** POSTs that only read (a body, so an identifier or a file never sits in an address), and the drivers' positions (they have their own push). */
const QUIET_PATHS = [
  /^\/students\/guardians\/lookup$/,
  /^\/students\/import\/(read|match)$/,
  /^\/staff\/teachers\/import\/read$/,
  /^\/fees\/collection\/read$/,
  /^\/transport\/tracking\//,
];

const SOCKET_ID = /^[\w-]{10,40}$/;

export function announceChanges(req: Request, res: Response, next: NextFunction): void {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return next();
  // Read now: the routers further in rewrite req.path.
  const path = req.path.replace(/\/+$/, "");
  const area = path.split("/")[1] ?? "";
  if (QUIET_AREAS.has(area) || QUIET_PATHS.some((quiet) => quiet.test(path))) return next();

  res.on("finish", () => {
    if (res.statusCode >= 300 || !req.user) return;
    const from = req.header("x-socket-id") ?? "";
    // The super admin works on a school from outside: the school named in the address is the one that changed.
    const named = area === "tenants" ? (path.split("/")[2] ?? null) : null;
    publishChange({
      tenantId: req.user.tenantId ?? named,
      // The platform's list of schools changes when a school does its onboarding, or the super admin acts on one.
      platform: area === "tenants" || area === "onboarding",
      area,
      by: SOCKET_ID.test(from) ? from : null,
    });
  });
  next();
}
