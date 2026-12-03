import type { AwayToday } from "../types";

/** What each way of not being here is called, in the Teachers away list and on the period it touches. */
export const AWAY_WORDS: Record<AwayToday, { word: string; tone: "danger" | "warning" | "neutral" }> = {
  absent: { word: "Absent", tone: "danger" },
  leave: { word: "On leave", tone: "warning" },
  not_in: { word: "Not checked in", tone: "neutral" },
};
