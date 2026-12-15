import { clock12 } from "./clock";
import type { Paper } from "../types";
import { formatDay } from "./academicYear";

/** What a paper says about itself, in words: "Valid till 31 Mar 2027", "Ends in 10 days", "Ended 3 days ago", "Not given". */
export function paperWords(p: Pick<Paper, "status" | "expiry" | "daysLeft">): string {
  if (p.status === "missing" || !p.expiry) return "Not given";
  const days = p.daysLeft ?? 0;
  if (p.status === "expired") return `Ended ${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"} ago`;
  if (p.status === "soon") return days === 0 ? "Ends today" : `Ends in ${days} day${days === 1 ? "" : "s"}`;
  return `Valid till ${formatDay(p.expiry)}`;
}

/**
 * What a mobile box keeps as it is typed or pasted: only digits, at most 10. A pasted "+91" or "0" in front is read, not kept (typed one
 * digit at a time the number never gets that long, so a number that begins with 91 is not cut).
 */
export function mobileDigits(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits.slice(0, 10);
}

/** What is wrong with a mobile box, in the server's words (10 digits, starting with 6, 7, 8 or 9); nothing when it is fine. */
export function mobileProblem(what: string, digits: string, required: boolean): string | undefined {
  if (!digits) return required ? "Enter the 10-digit mobile number" : undefined;
  return /^[6-9]\d{9}$/.test(digits) ? undefined : `The ${what} is 10 digits, starting with 6, 7, 8 or 9`;
}

/** The server's word about each box: its `details` by path. */
export function fieldErrorsOf(err: unknown, get: (e: unknown) => { details?: unknown } | null): Record<string, string> {
  const details = get(err)?.details;
  const out: Record<string, string> = {};
  if (Array.isArray(details)) for (const d of details as { path?: string; message?: string }[]) if (d.path && d.message && !out[d.path]) out[d.path] = d.message;
  return out;
}

/** "07:10" as "7:10 AM"; "" for none. */
export const clock = (time: string | null): string => (time ? clock12(time) : "");
