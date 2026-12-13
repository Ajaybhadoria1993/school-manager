import { createPublicKey, type JsonWebKey, type KeyObject } from "crypto";
import jwt from "jsonwebtoken";
import { env } from "../../../config/env";
import { ApiError } from "../../../utils/ApiError";

/**
 * Checks the ID token the "Sign in with Google" button hands the browser (a JWT signed by Google). Only what Google signed is
 * believed: the signature, that the token was made for THIS app (audience), and that it has not expired.
 */
const CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const ISSUERS: [string, string] = ["https://accounts.google.com", "accounts.google.com"];
const KEYS_FOR_MS = 60 * 60 * 1000;
/** A token naming a key we do not have asks Google again, but not more often than this. */
const REFETCH_AFTER_MS = 60 * 1000;

export interface GoogleIdentity {
  email: string;
  name: string;
}

const INVALID = () => ApiError.unauthorized("Google sign-in did not work. Please try again.", "GOOGLE_TOKEN_INVALID");
const UNREACHABLE = () => new ApiError(503, "Google sign-in is not available right now. Please try again.", undefined, "GOOGLE_UNAVAILABLE");

let keys = new Map<string, KeyObject>();
let fetchedAt = 0;

async function loadKeys(): Promise<void> {
  let body: { keys?: (JsonWebKey & { kid?: string })[] };
  try {
    const res = await fetch(CERTS_URL, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`certs ${res.status}`);
    body = (await res.json()) as typeof body;
  } catch {
    throw UNREACHABLE();
  }
  keys = new Map((body.keys ?? []).filter((key) => key.kid).map((key) => [key.kid!, createPublicKey({ key, format: "jwk" })]));
  fetchedAt = Date.now();
}

async function keyFor(kid: string): Promise<KeyObject> {
  const age = Date.now() - fetchedAt;
  if (age > KEYS_FOR_MS || (!keys.has(kid) && age > REFETCH_AFTER_MS)) await loadKeys();
  const key = keys.get(kid);
  if (!key) throw INVALID();
  return key;
}

/** For tests: forget the fetched keys. */
export function forgetGoogleKeys(): void {
  keys = new Map();
  fetchedAt = 0;
}

export async function verifyGoogleCredential(credential: string): Promise<GoogleIdentity> {
  if (!env.googleClientId) throw ApiError.notFound("Google sign-in is not set up on this server.", "GOOGLE_NOT_CONFIGURED");

  const kid = jwt.decode(credential, { complete: true })?.header.kid;
  if (!kid) throw INVALID();
  const key = await keyFor(kid);

  let claims: jwt.JwtPayload;
  try {
    claims = jwt.verify(credential, key, { algorithms: ["RS256"], audience: env.googleClientId, issuer: ISSUERS }) as jwt.JwtPayload;
  } catch {
    throw INVALID();
  }

  const email = typeof claims.email === "string" ? claims.email.trim().toLowerCase() : "";
  if (!claims.exp || !email || claims.email_verified !== true) throw INVALID();

  // Google's own rule for matching a person by email: it vouches for the address only when it is Gmail or a Google Workspace
  // domain (`hd`). For any other address the Google account may be older than the mailbox's present owner.
  if (!email.endsWith("@gmail.com") && !claims.hd) {
    throw ApiError.forbidden(
      "Google cannot confirm that this email address is yours today. Use a Gmail or school (Google Workspace) account, or sign in with your password.",
      "GOOGLE_EMAIL_NOT_AUTHORITATIVE"
    );
  }

  return { email, name: typeof claims.name === "string" ? claims.name : "" };
}
