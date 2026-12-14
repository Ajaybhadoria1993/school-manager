/** The school runs on Indian time, whatever the phone is set to. */
const IST_MS = 5.5 * 60 * 60 * 1000;

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const WEEKDAYS = 'Sun Mon Tue Wed Thu Fri Sat'.split(' ');

const inIndia = (now: Date) => new Date(now.getTime() + IST_MS);

/** "2026-11-05". */
export const todayInIndia = (now = new Date()) =>
  inIndia(now).toISOString().slice(0, 10);

export const hourInIndia = (now = new Date()) => inIndia(now).getUTCHours();

/** Minutes after midnight, in India. */
export const minutesInIndia = (now = new Date()) =>
  hourInIndia(now) * 60 + inIndia(now).getUTCMinutes();

export const greeting = (hour: number) =>
  hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

export function addDays(day: string, count: number): string {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + count);
  return at.toISOString().slice(0, 10);
}

/** "9:30 am" for a moment, in India. */
export function chatTime(iso: string): string {
  const at = inIndia(new Date(iso));
  const h = at.getUTCHours();
  const m = String(at.getUTCMinutes()).padStart(2, '0');
  return `${h % 12 === 0 ? 12 : h % 12}:${m} ${h < 12 ? 'am' : 'pm'}`;
}

/** "6 Dec, 10:32 am": the day and time something was done, in India. */
export function stamp(iso: string): string {
  return `${shortDay(todayInIndia(new Date(iso)))}, ${chatTime(iso)}`;
}

/** The line between the days of a conversation: "Today", "Yesterday", "4 Dec 2026". */
export function chatDay(iso: string, now = new Date()): string {
  const day = todayInIndia(new Date(iso));
  if (day === todayInIndia(now)) {
    return 'Today';
  }
  if (day === addDays(todayInIndia(now), -1)) {
    return 'Yesterday';
  }
  return `${shortDay(day)} ${day.slice(0, 4)}`;
}

/** "5 Nov". */
export function shortDay(day: string): string {
  const [, month, date] = day.split('-').map(Number);
  return `${date} ${MONTHS[month - 1]}`;
}

/** "9 Apr 2016". */
export const longDay = (day: string) =>
  `${shortDay(day.slice(0, 10))} ${day.slice(0, 4)}`;

/** "Thu, 5 Nov". */
export const weekdayDay = (day: string) =>
  `${WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]}, ${shortDay(day)}`;

/** "08:30" and "14:20" as "8:30 AM" and "2:20 PM". */
export function clock12(clock: string): string {
  const [h, m] = clock.split(':').map(Number);
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

export const toMinutes = (clock: string) => {
  const [h, m] = clock.split(':').map(Number);
  return h * 60 + m;
};

/** "just now", "5 min ago", "3 h ago", then the day. */
export function ago(iso: string, now = new Date()): string {
  const minutes = Math.floor((now.getTime() - Date.parse(iso)) / 60_000);
  if (minutes < 1) {
    return 'just now';
  }
  if (minutes < 60) {
    return `${minutes} min ago`;
  }
  if (minutes < 24 * 60) {
    return `${Math.floor(minutes / 60)} h ago`;
  }
  return shortDay(todayInIndia(new Date(iso)));
}

export const initialsOf = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part.charAt(0).toUpperCase())
    .join('');
