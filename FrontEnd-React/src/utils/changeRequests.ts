import type { AuthUser, ChangeRequest, ChangeTarget, LockState } from "../types";

/**
 * Who answers change requests (docs/requests.md): the session says it (`decidesRequests`); a session from an older server has no word, and then
 * the school admin does. Nothing given is locked for them.
 */
export const decidesRequests = (user: AuthUser | null | undefined): boolean => !!user && (user.decidesRequests ?? user.role === "school_admin");

export const targetKey = (t: ChangeTarget) => `${t.kind}|${t.targetId}|${t.part}`;

/** The part of a document side: "aadhaarCard", or "aadhaarCard:back". */
export const documentPart = (key: string, side: "front" | "back") => (side === "back" ? `${key}:back` : key);

/** Each thing's newest request of the person (the list comes newest first). */
export function latestByTarget(items: readonly ChangeRequest[]): Map<string, ChangeRequest> {
  const latest = new Map<string, ChangeRequest>();
  for (const r of items) if (!latest.has(targetKey(r))) latest.set(targetKey(r), r);
  return latest;
}

/** Where a thing stands for this person: see LockState. `given`: something was given (nothing given is free to give). */
export function lockStateOf(decides: boolean, given: boolean, latest: ChangeRequest | undefined): LockState {
  if (decides || !given) return "free";
  if (!latest || latest.status === "used") return "locked";
  if (latest.status === "pending") return "asked";
  if (latest.status === "approved") return "allowed";
  return "declined";
}

/** May the thing be changed now (free, or a request accepted)? */
export const mayChangeNow = (state: LockState) => state === "free" || state === "allowed";

/** How long a person changes what they gave on their own (2026-12-30; since 2026-12-29 everything given): the server's CHANGE_GRACE_MINUTES. */
export const GRACE_MINUTES = 15;

/** Still inside the minutes the person who gave it may change it on their own (the server says until when). */
export const isFresh = (file: { changeableUntil?: string } | null | undefined, now = Date.now()) => !!file?.changeableUntil && Date.parse(file.changeableUntil) > now;

/** Given, and its minutes are over (or it was someone else who gave it): the server said so, or the time has passed since the page was read. */
export const isLocked = (thing: { locked?: boolean; changeableUntil?: string }) => !!thing.locked || (!!thing.changeableUntil && !isFresh(thing));

/** The soonest end of the minutes still running among these, or null. */
export const freshTill = (things: readonly ({ changeableUntil?: string } | null | undefined)[]): string | null =>
  things.flatMap((t) => (isFresh(t) ? [t!.changeableUntil!] : [])).sort()[0] ?? null;

/** What a page calls one side of a paper while it works on it (its busy key). */
export const runKey = (key: string, side: "front" | "back") => (side === "back" ? `${key}:back` : key);
