import type { AuthUser } from "../types";
import { canOnSchool } from "./permissions";

/** A change from the days before, said as the card shows it: an arrow, a number, and which way is good. */
export interface Trend {
  /** "↑ +6%", "↑ 3 admitted", "New". */
  text: string;
  /** Good (green), bad (red) or neither (grey). */
  tone: "good" | "bad" | "neutral";
}

/** How a change is said on a card: an arrow, the sign and the number; `badWhenUp` flips which way is good (more absences is not). */
export function changeOf(change: number | "new" | null, badWhenUp = false, neutral = false): Trend | null {
  if (change === null) return null;
  if (change === "new") return { text: "New", tone: "neutral" };
  if (change === 0) return { text: "0%", tone: "neutral" };
  const up = change > 0;
  return { text: `${up ? "↑ +" : "↓ "}${change}%`, tone: neutral ? "neutral" : up === badWhenUp ? "bad" : "good" };
}

/** The permission of each part of the money and the inquiries, the same as the page it comes from (backend dashboard/constants.ts OFFICE_KEYS). */
export const OFFICE_KEYS = {
  money: ["accounts.reports"],
  inquiries: ["inquiries.view"],
} as const;

/** Whether this person sees any part of the money and the inquiries (only then is it asked for). */
export const seesOffice = (user: AuthUser) => Object.values(OFFICE_KEYS).some((keys) => canOnSchool(user, ...keys));
