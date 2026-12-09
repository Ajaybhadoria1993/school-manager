/**
 * The school's timings as the admin reads them (School timings): for each department, which classes follow which hours. A class follows the
 * most particular timing that covers a day (its own, then its department's, then the school's: the server's `resolveSchedule`), so classes
 * that follow the same timing every day are one row, and a row opens to Assembly, Period 1, Period 2 ... with their times.
 */
import { dot, plural, timeRange, weekdays } from '@/features/pages/format';

export interface TimingSchedule {
  id: string;
  name: string;
  /** 1 = Monday ... 7 = Sunday. */
  days: number[];
  scope: 'all' | 'only' | 'except';
  classIds: string[];
  /** A department's own timing: it is for the department's classes. */
  departmentId: string | null;
  slots: { kind: string; label: string; start: string; end: string }[];
}

export interface TimingClass {
  id: string;
  name: string;
  order: number;
  departmentId: string | null;
}

export interface TimingGroup {
  /** The classes (in the school's order) that follow the same timing every day. */
  classes: TimingClass[];
  /** The days of the week with the timing each follows; a day with no school is left out. */
  days: { days: number[]; schedule: TimingSchedule }[];
}

const hasPeriods = (s: TimingSchedule) =>
  s.slots.some(slot => slot.kind === 'period');

/** Whether a timing is for this class. */
function appliesTo(s: TimingSchedule, c: TimingClass): boolean {
  if (s.scope === 'only') {
    return (
      s.classIds.includes(c.id) ||
      (!!s.departmentId && s.departmentId === c.departmentId)
    );
  }
  if (s.scope === 'except') {
    return !s.classIds.includes(c.id);
  }
  return true;
}

/** A class's own day beats its department's, which beats the school's. */
const specificity = (s: TimingSchedule) =>
  s.scope !== 'only' ? 1 : s.departmentId ? 2 : 3;

/** The timing a class follows on a day: null when none covers it or the one that does has no periods (a holiday). */
export function timingOn(
  schedules: TimingSchedule[],
  c: TimingClass,
  day: number,
): TimingSchedule | null {
  const found = schedules.filter(s => s.days.includes(day) && appliesTo(s, c));
  if (found.length === 0) {
    return null;
  }
  const top = Math.max(...found.map(specificity));
  const winner = found
    .filter(s => specificity(s) === top)
    .sort((a, b) => a.id.localeCompare(b.id))[0];
  return hasPeriods(winner) ? winner : null;
}

/** What a day is made of: two timings with the same rows are the same hours, whatever they are called (each class may have had its own made). */
const hoursOf = (s: TimingSchedule) =>
  s.slots.map(x => `${x.kind}|${x.label}|${x.start}|${x.end}`).join(';');

/** The classes grouped by the hours they keep on each day; each group is in the order of its first class. */
export function groupClasses(
  schedules: TimingSchedule[],
  classes: TimingClass[],
): TimingGroup[] {
  const groups = new Map<string, TimingGroup>();
  for (const c of [...classes].sort(
    (a, b) => a.order - b.order || a.name.localeCompare(b.name),
  )) {
    const week = [1, 2, 3, 4, 5, 6, 7].map(day => timingOn(schedules, c, day));
    const key = week.map(s => (s ? hoursOf(s) : '-')).join(',');
    const found = groups.get(key);
    if (found) {
      found.classes.push(c);
      continue;
    }
    const days: TimingGroup['days'] = [];
    week.forEach((schedule, i) => {
      if (!schedule) {
        return;
      }
      const same = days.find(d => hoursOf(d.schedule) === hoursOf(schedule));
      if (same) {
        same.days.push(i + 1);
      } else {
        days.push({ days: [i + 1], schedule });
      }
    });
    groups.set(key, { classes: [c], days });
  }
  return [...groups.values()];
}

/** "Pre-Nursery", "Nursery, LKG, UKG", "All 14 classes", "Class 1, Class 2, +4 more". */
export function classesTitle(group: TimingClass[], of: number): string {
  if (group.length === 1) {
    return group[0].name;
  }
  if (group.length === of) {
    return `All ${of} classes`;
  }
  const names = group.map(c => c.name);
  return names.length <= 3
    ? names.join(', ')
    : `${names.slice(0, 2).join(', ')}, +${names.length - 2} more`;
}

/** The rows of one day, each named the way the school reads it: Assembly, Period 1, Period 2, Lunch. */
export function dayLines(s: TimingSchedule): [string, string][] {
  let n = 0;
  return s.slots.map(slot => {
    if (slot.kind === 'period') {
      n += 1;
    }
    const label =
      slot.kind === 'period'
        ? slot.label || `Period ${n}`
        : slot.label || (slot.kind === 'lunch' ? 'Lunch' : 'Break');
    return [label, timeRange(slot.start, slot.end)];
  });
}

/** What a group is in one line: "Mon – Sat · 5 periods · 8:15 AM – 12:20 PM" (a week that differs by day says each). */
export function groupSummary(group: TimingGroup): string {
  if (group.days.length === 0) {
    return 'No school timing';
  }
  return group.days
    .map(d => {
      const slots = d.schedule.slots;
      const periods = slots.filter(s => s.kind === 'period').length;
      return dot(
        weekdays(d.days),
        plural(periods, 'period'),
        timeRange(slots[0]?.start, slots[slots.length - 1]?.end),
      );
    })
    .join('  |  ');
}

/** The lines of an opened group: its classes, then for each run of days the timing's rows. */
export function groupDetails(group: TimingGroup): [string, string][] {
  const lines: [string, string][] = [
    ['Classes', group.classes.map(c => c.name).join(', ')],
  ];
  for (const d of group.days) {
    lines.push([weekdays(d.days), d.schedule.name]);
    lines.push(...dayLines(d.schedule));
  }
  return lines;
}
