/**
 * Times as people read them (2026-12-12, owner: "13:00 14:00 nahi, 12 hrs wala, AM PM ke saath"). The server and the forms keep "13:00"; every place
 * that shows a time to a person goes through `clock12` (or `span12` for from-to), and a typed time through `readClock`.
 */

const pad = (n: number) => String(n).padStart(2, "0");

/** "15:45" -> "3:45 PM", "00:05" -> "12:05 AM", "24:00" -> "12:00 AM". What is not a clock comes back as it is. */
export function clock12(clock: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(clock);
  if (!match) return clock;
  const h = Number(match[1]) % 24;
  return `${h % 12 === 0 ? 12 : h % 12}:${match[2]} ${h < 12 ? "AM" : "PM"}`;
}

/** "8:30 AM to 2:20 PM"; narrow places join with a dash. */
export const span12 = (span: { start: string; end: string }, join = " to "): string => `${clock12(span.start)}${join}${clock12(span.end)}`;

/**
 * What was typed in a time box, as "13:30"; null while it is not a whole time. "1:30 pm", "1.30PM", "1 pm", "13:30" and "0830" are all read. An hour
 * from 1 to 6 with no AM or PM is the afternoon (no school day starts at 1:30 in the night); written "01:30" it is taken as it stands.
 */
export function readClock(text: string): string | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, " ");
  const match = /^(\d{1,2})(?:[:.](\d{2}))? ?([ap])\.?m\.?$/.exec(t) ?? /^(\d{1,2})[:.](\d{2})()$/.exec(t) ?? /^(\d{2})(\d{2})()$/.exec(t);
  if (!match) return null;
  let h = Number(match[1]);
  const m = Number(match[2] ?? 0);
  if (m > 59) return null;
  if (match[3]) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (match[3] === "p" ? 12 : 0);
  } else if (h > 23) return null;
  else if (match[1].length === 1 && h >= 1 && h <= 6) h += 12;
  return `${pad(h)}:${pad(m)}`;
}
