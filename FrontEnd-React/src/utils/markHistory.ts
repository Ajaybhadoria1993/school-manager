import type { MarkLogLine } from "../types";

/** How many times a child's marks were changed after they were first entered (the first entry is no change). */
export const timesChanged = (history: readonly MarkLogLine[] | undefined): number => (history ?? []).filter((h) => h.from !== null).length;

/** One line of the record in words: "Entered 15 / 20", "15 / 20 → 16 / 20", "16 / 20 taken away". */
export const historyWords = (h: Pick<MarkLogLine, "from" | "to">): string => (h.from === null ? `Entered ${h.to ?? ""}` : h.to === null ? `${h.from} taken away` : `${h.from} → ${h.to}`);

/** "Changed once", "Changed 3 times". */
export const changedText = (times: number): string => (times === 1 ? "Changed once" : `Changed ${times} times`);
