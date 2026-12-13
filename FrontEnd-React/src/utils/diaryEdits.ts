/**
 * When a diary can still be changed (the owner's rule, 2026-12-06). The server keeps the rule (backend: classroom/services/diaryRules.ts);
 * the website and the phone only say it in the same words: written, then changed twice more until the next school day begins (2026-12-08:
 * a Sunday, a holiday or a day with no classes in between keeps it open).
 */

/** "6 Dec, 10:32 am": the day and the time something was done, in India. */
export function diaryStamp(iso: string): string {
  const at = new Date(iso);
  const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(at);
  const time = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }).format(at);
  return `${day}, ${time.toLowerCase()}`;
}

/** "10:32 am": the time something was done, in India. */
export function diaryTime(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }).format(new Date(iso)).toLowerCase();
}

/** What Save says first: whether the page can still be changed after this save. A first save is free; a change takes one of those left. */
export function confirmWords(entry: unknown, editsLeft: number): { title: string; message: string } {
  const after = entry ? editsLeft - 1 : editsLeft;
  if (after <= 0) {
    return {
      title: entry ? "This is the last change" : "Save once",
      message: "After saving, this class work and homework cannot be edited again. Please cross-check it once.",
    };
  }
  return {
    title: "Save this?",
    message: after === 1 ? "After saving you can edit it once more, until the next school day." : `After saving you can edit it ${after} more times, until the next school day.`,
  };
}
