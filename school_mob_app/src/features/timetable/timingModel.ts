/**
 * The school's timings as the admin reads them (School timings): the whole school's timing with the classes that follow it, then each department
 * or class whose timing is different. A class follows the most particular timing that covers a day (its own, then its department's, then the
 * school's: the server's `resolveSchedule`).
 */
import { timeRange } from '@/features/pages/format';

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
  days: {
    days: number[];
    schedule: TimingSchedule;
    /** The whole school's card: when its last class ends, if that is later than its own rows, and who that is. */
    until?: string;
    last?: string;
  }[];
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

/** The minutes between two times of a day ("08:15", "08:55"). */
const minutesOf = (slot: { start: string; end: string }) => {
  const at = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  return at(slot.end) - at(slot.start);
};

export interface DayLine {
  label: string;
  /** "8:30 AM – 9:10 AM". */
  time: string;
  minutes: number;
  period: boolean;
}

/** The rows of one day, each named the way the school reads it: Assembly, Period 1, Period 2, Lunch. */
export function dayLines(s: TimingSchedule): DayLine[] {
  let n = 0;
  return s.slots.map(slot => {
    const period = slot.kind === 'period';
    if (period) {
      n += 1;
    }
    return {
      label:
        slot.label ||
        (period ? `Period ${n}` : slot.kind === 'lunch' ? 'Lunch' : 'Break'),
      time: timeRange(slot.start, slot.end),
      minutes: minutesOf(slot),
      period,
    };
  });
}

/** When a day is over. */
const endOf = (s: TimingSchedule) => s.slots[s.slots.length - 1]?.end ?? '';

/** From when to when a day runs; `until` when the school is open longer than its own rows. */
export const schoolHours = (s: TimingSchedule, until?: string) =>
  timeRange(s.slots[0]?.start, until ?? endOf(s));

/** From when to when the classes of a day run: from its first period, not the assembly before it (2026-12-29, the owner). */
export const classHours = (s: TimingSchedule) =>
  timeRange(s.slots.find(x => x.kind === 'period')?.start, endOf(s));

/** How long the periods of a day are: "40 min each", "7 × 40 min, 1 × 50 min", or "35 to 50 min" when they are of three lengths or more. */
export function periodLengths(s: TimingSchedule): string {
  const count = new Map<number, number>();
  for (const line of dayLines(s).filter(l => l.period)) {
    count.set(line.minutes, (count.get(line.minutes) ?? 0) + 1);
  }
  const lengths = [...count.keys()].sort((a, b) => a - b);
  if (lengths.length === 1) {
    return `${lengths[0]} min each`;
  }
  return lengths.length === 2
    ? [...count]
        .sort((a, b) => b[1] - a[1])
        .map(([min, n]) => `${n} × ${min} min`)
        .join(', ')
    : `${lengths[0]} to ${lengths[lengths.length - 1]} min`;
}

/** One card of the page: a timing, and who follows it. */
export interface TimingCardData {
  /** The whole school's card says the school's time; a class's or a department's runs from its first period. */
  school?: boolean;
  title: string;
  /** "All 13 classes", "10 of 13 classes", "3 classes". */
  count: string;
  /** Who follows it: the classes of each department, in the school's order (without the department's name when the title says it). */
  classes: { department: string | null; names: string }[];
  days: TimingGroup['days'];
}

const classCount = (n: number) => `${n} ${n === 1 ? 'class' : 'classes'}`;

/**
 * The whole school's timing, then the ones that differ from it. `school.count` and its classes are those that really keep the school's hours: a
 * class with a timing of its own that has the very same rows is not different.
 */
export function timingCards(
  schedules: TimingSchedule[],
  departments: { id: string; name: string }[],
  classes: TimingClass[],
): { school: TimingCardData; own: (TimingCardData & { id: string })[] } {
  const known = new Set(departments.map(d => d.id));
  const nameOf = (c: TimingClass) => c.name;
  // Someone of no class and no department keeps the school's own timing.
  const nobody: TimingClass = {
    id: '',
    name: '',
    order: 0,
    departmentId: null,
  };
  const weekKey = (g: TimingGroup) =>
    g.days.map(d => `${d.days.join('')}=${hoursOf(d.schedule)}`).join('/');
  const [usual] = groupClasses(schedules, [nobody]);
  // The school ends with its last class (2026-12-29, the owner).
  const schoolDays = usual.days.map(d => {
    const ends = classes.map(c => ({
      name: c.name,
      end: d.days
        .map(day => timingOn(schedules, c, day))
        .reduce((late, s) => (s && endOf(s) > late ? endOf(s) : late), ''),
    }));
    const until = ends.reduce(
      (late, e) => (e.end > late ? e.end : late),
      endOf(d.schedule),
    );
    if (until === endOf(d.schedule)) {
      return d;
    }
    const last = ends.filter(e => e.end === until);
    return {
      ...d,
      until,
      last: last.length === 1 ? last[0].name : classCount(last.length),
    };
  });
  const follows: TimingCardData['classes'] = [];
  const own: (TimingCardData & { id: string })[] = [];
  let following = 0;
  for (const dep of [...departments, { id: '', name: 'Other classes' }]) {
    const mine = classes.filter(c =>
      dep.id
        ? c.departmentId === dep.id
        : !c.departmentId || !known.has(c.departmentId),
    );
    for (const group of groupClasses(schedules, mine)) {
      const names = group.classes.map(nameOf).join(', ');
      if (weekKey(group) === weekKey(usual)) {
        follows.push({ department: dep.name, names });
        following += group.classes.length;
        continue;
      }
      const whole = !!dep.id && group.classes.length === mine.length;
      own.push({
        id: group.classes.map(c => c.id).join(','),
        title: whole ? dep.name : names,
        count: classCount(group.classes.length),
        // The title names the classes already, unless it is the department's name.
        classes: whole ? [{ department: null, names }] : [],
        days: group.days,
      });
    }
  }
  return {
    school: {
      school: true,
      title: 'Whole school',
      count:
        following === classes.length
          ? `${following > 1 ? 'All ' : ''}${classCount(following)}`
          : `${following} of ${classCount(classes.length)}`,
      classes: follows,
      days: schoolDays,
    },
    own,
  };
}
