import crypto from "crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import type { UserRole } from "../main/users/models/User";

// bcrypt is slow on purpose: 12 rounds for real passwords. The tests hash a dozen passwords for every school they make, so they use the
// cheapest setting (a hash made at 12 rounds still verifies: the cost is stored in the hash).
const BCRYPT_ROUNDS = process.env.NODE_ENV === "test" ? 4 : 12;

export type Platform = "web" | "ios" | "android";

/** What the access token carries. Everything else is loaded from the database on each request. */
export interface AccessTokenPayload {
  userId: string;
  role: UserRole;
  tenantId: string | null;
  /** The login session (the refresh token's family) this token belongs to: signing out ends the session, and with it this token. Absent only on a token made before it existed. */
  sid?: string;
  /** Filled once per request by requirePermission (it is not in the token): what this login may do, by the school's Permissions. */
  permissions?: string[];
  /** Filled with `permissions`: which of them work on the whole school's pages (a teacher: only what their staff role gives, if they have one). */
  schoolPermissions?: string[];
  /** Set (never in the token) when the request was moved to another medium of the school: the side the login belongs to. */
  homeTenantId?: string;
}

export interface RefreshTokenPayload {
  sub: string; // user id
  jti: string; // identifies this exact refresh token (rotates on every refresh)
  fid: string; // "family": one per login, kept across rotations, so a replaced session is told apart from a replayed one
  platform: Platform;
}

/** Random single-use token to put in an email link. Only its hash is ever stored. */
export function generateToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("hex");
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

/**
 * The `passwordHash` of a login nobody signs in to with a password (a parent's account, a teacher's before the invitation is opened): the
 * hash of a random 256-bit value that is thrown away. No cost makes that safer, so it takes bcrypt's cheapest setting instead of the
 * real passwords' 12 rounds (about 1.5 s of CPU each, during which the server answers nobody else).
 */
export async function hashUnusablePassword(): Promise<string> {
  return bcrypt.hash(generateToken(), 4);
}

export function comparePassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

// A real bcrypt hash of a random value. Comparing against it when the email is unknown
// makes "no such user" cost the same time as "wrong password", so response time doesn't
// reveal which emails exist.
let dummyHash: Promise<string> | null = null;
export function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword(generateToken(16));
  return dummyHash;
}

export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, env.jwtSecret, {
    expiresIn: env.accessTokenExpiresIn as jwt.SignOptions["expiresIn"],
  });
}

/** `ignoreExpiration`: only for a socket that is already open (src/realtime/socket.ts), which asks "is this session still alive?", not "is this token fresh?". */
export function verifyAccessToken(token: string, ignoreExpiration = false): AccessTokenPayload & { iat?: number; exp?: number } {
  return jwt.verify(token, env.jwtSecret, { ignoreExpiration }) as AccessTokenPayload & { iat?: number; exp?: number };
}

/**
 * Whose access token this is, for counting requests only (middleware/rateLimit.ts): signed by us, expired or not. null for anything else.
 * It lets nobody in; `requireAuth` does that.
 */
export function accessTokenOwner(token: string): string | null {
  try {
    return (jwt.verify(token, env.jwtSecret, { ignoreExpiration: true }) as AccessTokenPayload).userId ?? null;
  } catch {
    return null;
  }
}

/**
 * Signing is deterministic: the same payload with the same `at` always gives the same string, which
 * is how a token can be handed out again byte for byte (see TokenService.rotate). Without `at`, the
 * token is stamped now and lives for REFRESH_TOKEN_EXPIRES_IN.
 */
export function signRefreshToken(payload: RefreshTokenPayload, at?: { iat: number; exp: number }): string {
  if (at) return jwt.sign({ ...payload, iat: at.iat, exp: at.exp }, env.refreshTokenSecret);
  return jwt.sign(payload, env.refreshTokenSecret, {
    expiresIn: env.refreshTokenExpiresIn as jwt.SignOptions["expiresIn"],
  });
}

export function verifyRefreshToken(token: string): RefreshTokenPayload & { iat?: number; exp?: number } {
  return jwt.verify(token, env.refreshTokenSecret) as RefreshTokenPayload & { iat?: number; exp?: number };
}

/** Password policy shared by every endpoint that sets a password. */
export const PASSWORD_POLICY_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^\w\s]).{8,72}$/;
export const PASSWORD_POLICY_MESSAGE =
  "Password must be 8-72 characters with an uppercase letter, a lowercase letter, a number and a special character";

/**
 * bcrypt reads only the first 72 BYTES of a password and ignores the rest, and a letter outside the English alphabet takes 2 to 4 bytes.
 * Without this check a long password of such letters would be accepted and then silently cut short, so a different password with the same
 * start would sign in too.
 */
export const PASSWORD_MAX_BYTES = 72;
export const PASSWORD_TOO_LONG_MESSAGE = "Password is too long: use at most 72 bytes (letters outside English count as 2 to 4 each)";
export const passwordFitsBcrypt = (plain: string) => Buffer.byteLength(plain, "utf8") <= PASSWORD_MAX_BYTES;
