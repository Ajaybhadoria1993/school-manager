/** The dates and times of what is given and changed (a day's diary, marks), said the same way on the website and the phone. */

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
