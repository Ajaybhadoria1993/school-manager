import type { ActivityRow } from "../types";
import { clock12 } from "./clock";
import { monthYear, stampDay } from "./dateRange";
import { istDay } from "./students";

/** The words of the Login activity page. Every time is India's, written 12-hour. */

/** "3:45 PM". */
export function timeOf(iso: string): string {
  return clock12(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(new Date(iso)));
}

/** "13 Dec 26, 9:05 AM". */
export const momentOf = (iso: string): string => `${stampDay(istDay(iso))}, ${timeOf(iso)}`;

/** "45 min", "2 h 15 min", or a dash for none. */
export function usedFor(minutes: number): string {
  if (minutes <= 0) return "—";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours === 0 ? `${rest} min` : rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** What the Status column says of a person. */
export function statusOf(person: ActivityRow): { words: string; tone: "success" | "neutral" | "warning" } {
  if (person.online) return { words: "Online", tone: "success" };
  if (person.login === "none") return { words: "No login", tone: "warning" };
  if (person.login === "pending") return { words: "Invite not opened", tone: "warning" };
  if (person.login === "off") return { words: "Login off", tone: "warning" };
  return { words: person.lastSeenAt ? `Last seen ${momentOf(person.lastSeenAt)}` : "Never used", tone: "neutral" };
}

/** One bar of a chart: minutes. */
export interface Bar {
  key: string;
  /** Said in full when the bar is pointed at. */
  label: string;
  /** The short word under it. */
  tick: string;
  value: number;
}

/** A chart says "0 min" for none, never a dash. */
export const chartTime = (minutes: number): string => (minutes <= 0 ? "0 min" : usedFor(Math.round(minutes)));

const TOPS = [10, 20, 30, 60, 120, 240, 360, 480, 720, 960, 1440];

/** The amount at the top of a chart: the next round one above the tallest bar. */
export function chartTop(max: number): number {
  return TOPS.find((top) => top >= max) ?? Math.ceil(max / 1440) * 1440;
}

/** "9 AM". */
export const hourName = (hour: number): string => `${hour % 12 || 12} ${hour % 24 < 12 ? "AM" : "PM"}`;

/** The school day (7 AM to 8 PM), stretched to any hour outside it that was used. */
export function hourBars(hours: number[]): Bar[] {
  const used = hours.flatMap((minutes, hour) => (minutes > 0 ? [hour] : []));
  const first = Math.min(7, ...used);
  const last = Math.max(19, ...used);
  return Array.from({ length: last - first + 1 }, (_, i) => {
    const hour = first + i;
    return { key: String(hour), label: `${hourName(hour)} to ${hourName((hour + 1) % 24)}`, tick: hourName(hour), value: hours[hour] ?? 0 };
  });
}

/** A bar for each day; past two months, a bar for each month. */
export function dayBars(days: { day: string; minutes: number }[]): Bar[] {
  if (days.length <= 62) return days.map((d) => ({ key: d.day, label: stampDay(d.day), tick: stampDay(d.day).slice(0, -3), value: d.minutes }));
  const months = new Map<string, number>();
  for (const d of days) months.set(d.day.slice(0, 7), (months.get(d.day.slice(0, 7)) ?? 0) + d.minutes);
  return [...months].map(([month, minutes]) => {
    const name = monthYear(`${month}-01`);
    return { key: month, label: name, tick: name.slice(0, 3), value: minutes };
  });
}

export type ActivitySort = "most" | "least" | "seen" | "name";

export const ACTIVITY_SORTS: { value: ActivitySort; label: string }[] = [
  { value: "name", label: "Name A to Z" },
  { value: "most", label: "Most active first" },
  { value: "least", label: "Least active first" },
  { value: "seen", label: "Last seen first" },
];

export function sortPeople(people: ActivityRow[], sort: ActivitySort): ActivityRow[] {
  const seen = (a: ActivityRow, b: ActivityRow) => (b.lastSeenAt ?? "").localeCompare(a.lastSeenAt ?? "");
  const name = (a: ActivityRow, b: ActivityRow) => a.name.localeCompare(b.name);
  const by: Record<ActivitySort, (a: ActivityRow, b: ActivityRow) => number> = {
    most: (a, b) => b.minutes - a.minutes || seen(a, b) || name(a, b),
    least: (a, b) => a.minutes - b.minutes || name(a, b),
    seen: (a, b) => seen(a, b) || name(a, b),
    name,
  };
  return [...people].sort(by[sort]);
}
