import rateLimit, { ipKeyGenerator, type Options } from "express-rate-limit";
import type { Request } from "express";
import { env } from "../config/env";
import { accessTokenOwner } from "../utils/authUtils";

// Tests switch the limiters off (DISABLE_RATE_LIMIT=1) except the ones that check them.
// Evaluated per request, so a test can flip it at runtime. Never set in production.
const skipForTests = () => process.env.DISABLE_RATE_LIMIT === "1";

const MINUTE = 60 * 1000;

/** Every limiter has its own counter: one busy endpoint must never use up another's allowance. */
function limiter(options: Partial<Options>) {
  return rateLimit({ standardHeaders: true, legacyHeaders: false, skip: skipForTests, ...options });
}

const tooMany = (message: string) => ({ success: false, message, code: "RATE_LIMITED" });

const ipOf = (req: Request) => ipKeyGenerator(req.ip ?? "unknown");

/** The email or username a login attempt is for, normalised like the validator does (trim + lowercase). */
function attemptedIdentifier(req: Request): string {
  const identifier: unknown = req.body?.identifier ?? req.body?.email;
  return typeof identifier === "string" ? identifier.trim().toLowerCase() : "";
}

// "Scan from phone": an open window asks every 3 seconds whether the photo has come (GET /phone-uploads/<id>).
const PHONE_POLL = /^\/phone-uploads\/[a-f\d]{24}\/?$/i;

/**
 * Who a request is counted for: the signed-in person (their access token, which only this server can sign), else the address. A whole
 * school is often one address, so counting by address would let one busy morning lock everybody out. This runs before requireAuth: it
 * only counts, it lets nobody in.
 */
function personOrAddress(req: Request): string {
  const [scheme, token] = (req.headers.authorization ?? "").split(" ");
  const userId = scheme.toLowerCase() === "bearer" && token ? accessTokenOwner(token) : null;
  return userId ? `user:${userId}` : ipOf(req);
}

// Generous default so normal dashboard usage (many small GETs) never trips it. The phone-upload asking is left out and counted by its own
// limits below.
export const apiLimiter = limiter({
  windowMs: 15 * MINUTE,
  limit: 600,
  keyGenerator: personOrAddress,
  skip: (req) => skipForTests() || (req.method === "GET" && PHONE_POLL.test(req.path)),
  message: tooMany("Too many requests, please try again shortly."),
});

// The asking, before the sign-in is read: only a ceiling against a flood, roomy for a whole school behind one address.
export const phonePollIpLimiter = limiter({
  windowMs: 15 * MINUTE,
  limit: 6000,
  message: tooMany("Too many requests, please try again shortly."),
});

// The asking of one signed-in person (the route runs after requireAuth): an open window asks 20 times a minute, a code lives 10 minutes.
export const phonePollLimiter = limiter({
  windowMs: 15 * MINUTE,
  limit: 600,
  keyGenerator: (req) => `user:${req.user?.userId ?? ipOf(req)}`,
  message: tooMany("Too many requests. Please wait a few minutes and try again."),
});

// Blunts password guessing against one account. Keyed by IP + attempted email or username so one slow user on a
// shared IP (a school office behind one router) doesn't lock everyone else out. The identifier is
// normalised first: "a@x.com", " a@x.com" and "A@X.com " are the same account. Only failures count.
export const loginLimiter = limiter({
  windowMs: 15 * MINUTE,
  limit: env.loginRateLimitMax,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${ipOf(req)}:${attemptedIdentifier(req)}`,
  message: tooMany("Too many login attempts. Please wait a few minutes and try again."),
});

// The same guessing spread over many emails from one place (password spraying, or a flood of
// unknown emails, each of which costs a full password hash). Failures only, and roomier than the above.
export const loginIpLimiter = limiter({
  windowMs: 15 * MINUTE,
  limit: env.loginRateLimitMax * 3,
  skipSuccessfulRequests: true,
  keyGenerator: ipOf,
  message: tooMany("Too many login attempts from this network. Please wait a few minutes and try again."),
});

// A school's phone, a branch's phone and an administrator's mobile are refused when another school or a parent has the number (phoneRules).
// Whoever keeps trying numbers could list who has which, so each person gets a few refusals in a while. Only refusals count (the error
// handler marks them): saving a form, even many times, never uses the allowance up. The route runs after requireAuth.
export const numberTryLimiter = limiter({
  windowMs: 15 * MINUTE,
  limit: 10,
  skipSuccessfulRequests: true,
  requestWasSuccessful: (_req, res) => res.locals.numberRefused !== true,
  keyGenerator: (req) => `user:${req.user?.userId ?? ipOf(req)}`,
  message: tooMany("Too many numbers tried. Please wait a few minutes and try again."),
});

// Sending invitations costs real email, so cap it per signed-in user (the route runs after requireAuth).
export const inviteLimiter = limiter({
  windowMs: 60 * MINUTE,
  limit: 30,
  keyGenerator: (req) => `user:${req.user?.userId ?? ipOf(req)}`,
  message: tooMany("Too many invitations in a short time. Please wait a while."),
});

// Chat messages, which ring the other person's phone: far more than anyone types, and a stop to a flood (the route runs after requireAuth).
export const chatSendLimiter = limiter({
  windowMs: MINUTE,
  limit: 30,
  keyGenerator: (req) => `user:${req.user?.userId ?? ipOf(req)}`,
  message: tooMany("Too many messages in a short time. Please wait a minute."),
});

// Reporting, blocking and hiding in chat: a report rings the people who run the school.
export const chatReportLimiter = limiter({
  windowMs: 10 * MINUTE,
  limit: 30,
  keyGenerator: (req) => `user:${req.user?.userId ?? ipOf(req)}`,
  message: tooMany("Too many tries in a short time. Please wait a few minutes."),
});

// Registering a school sends an email to any address typed into a public form, so keep it tight per IP.
export const signupLimiter = limiter({
  windowMs: 60 * MINUTE,
  limit: 8,
  message: tooMany("Too many sign-up attempts. Please try again in a while."),
});

// Silent token refresh: every signed-in browser does it about every 15 minutes, and a whole school
// can sit behind one IP, so this is far roomier than the endpoints a person types into.
export const refreshLimiter = limiter({
  windowMs: 15 * MINUTE,
  limit: 300,
  message: tooMany("Too many requests. Please wait a few minutes and try again."),
});

// "Forgot password" sends email to any address typed into a public form.
export const forgotPasswordLimiter = limiter({
  windowMs: 15 * MINUTE,
  limit: 10,
  message: tooMany("Too many requests. Please wait a few minutes and try again."),
});

// Setting a new password costs a password hash; the reset token itself cannot be guessed.
export const resetPasswordLimiter = limiter({
  windowMs: 15 * MINUTE,
  limit: 20,
  message: tooMany("Too many requests. Please wait a few minutes and try again."),
});

// The parent app's sign-in codes cost a WhatsApp message each. Each number has its own limit (ParentAuthService); this one stops one place
// asking for many numbers, and is roomy because many phones can share one mobile network's address.
export const parentCodeLimiter = limiter({
  windowMs: 15 * MINUTE,
  limit: 30,
  message: tooMany("Too many codes asked for. Please wait a few minutes and try again."),
});

// Typing a code and choosing the school (a code also stops after a few wrong tries).
export const parentCodeCheckLimiter = limiter({
  windowMs: 15 * MINUTE,
  limit: 60,
  message: tooMany("Too many attempts. Please wait a few minutes and try again."),
});

// Looking up and accepting an invitation or sign-up link (one-time tokens, so a handful per IP is plenty).
export const inviteLinkLimiter = limiter({
  windowMs: 15 * MINUTE,
  limit: 30,
  message: tooMany("Too many requests. Please wait a few minutes and try again."),
});

// The phone's side: a look and a send per code. Counted for each code, because a school's phones share one WiFi address; the general
// limit above still holds each address (a code cannot be guessed: 256 random bits).
export const phoneUploadLimiter = limiter({
  windowMs: 15 * MINUTE,
  limit: 30,
  keyGenerator: (req) => `phone:${(req.header("x-upload-link") ?? "").slice(0, 64)}:${ipOf(req)}`,
  message: tooMany("Too many requests. Please wait a few minutes and try again."),
});

// A driver's phone sends its position every few seconds (about 12 a minute): roomy for that, tight for anything guessing a tracking link.
// Keyed by the vehicle named in the link, so one busy vehicle never uses up another's allowance.
export const trackingPingLimiter = limiter({
  windowMs: MINUTE,
  limit: 60,
  keyGenerator: (req) => {
    const link = req.header("x-tracking-link") ?? "";
    return `tracking:${link.split(".")[0] || "none"}:${ipOf(req)}`;
  },
  message: tooMany("Too many position updates. Please wait a moment."),
});
