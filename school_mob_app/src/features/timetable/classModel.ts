/** A class's week as the admin reads it (Class timetables): the server's grid turned into lines a phone can show. */
import { addDays, shortDay } from '@/core/utils/dates';

export interface GridSlot {
  kind: string;
  label: string;
  start: string;
  end: string;
  period: number | null;
}

/** The part of `GET /timetable/grid` the app reads. */
export interface ClassGrid {
  unit: { label: string };
  status: 'draft' | 'published';
  classTeacher?: { id: string; name: string } | null;
  days: { day: number; name: string; slots: GridSlot[] }[];
  cells: {
    day: number;
    period: number;
    lessons: {
      subjectId: string;
      teacherId: string | null;
      room: string | null;
    }[];
  }[];
  allotments: {
    subjectId: string;
    subjectName: string;
    teacherId: string | null;
    periodsPerWeek: number;
  }[];
  teachers: { id: string; name: string }[];
  /** The periods of this week's dates whose teacher is on leave (2026-12-31); missing from an older server. */
  leaves?: { periods: LeavePeriodOfClass[] };
}

/** A period of the class on one date whose teacher is on leave. */
export interface LeavePeriodOfClass {
  date: string;
  period: number;
  subjectId: string;
  /** Who is on leave. */
  name: string;
  /** Who the school put in for them, or nobody yet. */
  substitute: string | null;
}

/** What a period says while its teacher is on leave: free until somebody is put in, then the subject with that teacher. */
export const onLeaveWords = (
  leave: Pick<LeavePeriodOfClass, 'name' | 'substitute'>,
  subject: string,
) =>
  leave.substitute
    ? {
        title: subject,
        sub: leave.substitute,
        tag: `${leave.name} on leave`,
      }
    : {
        title: 'Free period',
        sub: `${subject} · ${leave.name}`,
        tag: 'Teacher on leave',
      };

export interface WeekLine {
  key: string;
  kind: 'period' | 'break' | 'lunch';
  /** "P3" for a period, nothing for a break. */
  badge: string;
  /** "Period 3", "Lunch". */
  label: string;
  start: string;
  end: string;
  subject: string;
  teacher: string;
  room: string;
  free: boolean;
  period: number | null;
  /** Its teacher is on leave that date. */
  leave?: LeavePeriodOfClass;
}

export interface WeekDay {
  day: number;
  name: string;
  short: string;
  lines: WeekLine[];
  /** Periods in the day, and the ones with a lesson in them. */
  periods: number;
  filled: number;
  start: string;
  end: string;
}

export interface ClassWeek {
  days: WeekDay[];
  subjects: { name: string; teacher: string; perWeek: number }[];
}

/** 1 = Monday … 7 = Sunday, the way the timetable counts its days. */
export function weekdayNumber(iso: string): number {
  const d = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/**
 * Which of the timetable's weeks (1 to 4) a date is in: a Monday-to-Sunday week is numbered by the day of the month its Monday falls on (1st-7th is
 * Week 1, 8th-14th Week 2, 15th-21st Week 3, 22nd on Week 4). The same rule as the server's, so the app asks for the week the school is in.
 */
export function weekOfDate(iso: string): number {
  const monday = dateOfDay(iso, 1);
  return Math.min(4, Math.ceil(Number(monday.slice(8)) / 7));
}

/** The date of a day (1 = Monday … 7 = Sunday) in the Monday-to-Sunday week that holds `today`. */
export function dateOfDay(today: string, day: number): string {
  return addDays(today, day - weekdayNumber(today));
}

/** The day to open on: today when it has lessons, else the first day that has some (a Sunday with a timing but no lesson is not a day to read first). */
export function openDay(week: ClassWeek, today: number): number | null {
  const has = (d: WeekDay) => d.filled > 0;
  return (
    (
      week.days.find(d => d.day === today && has(d)) ??
      week.days.find(has) ??
      week.days[0]
    )?.day ?? null
  );
}

/** `shown`: a day of the week on screen, for who is on leave on its dates. */
export function buildClassWeek(grid: ClassGrid, shown?: string): ClassWeek {
  const subject = new Map(grid.allotments.map(a => [a.subjectId, a]));
  const teacher = new Map(grid.teachers.map(t => [t.id, t.name]));
  const cell = new Map(grid.cells.map(c => [`${c.day}-${c.period}`, c]));

  const days: WeekDay[] = grid.days.map(d => {
    const slots = [...d.slots].sort((a, b) => a.start.localeCompare(b.start));
    const lines: WeekLine[] = slots.map(slot => {
      const key = `${d.day}-${slot.start}`;
      if (slot.kind !== 'period' || slot.period === null) {
        return {
          key,
          kind: slot.kind === 'lunch' ? 'lunch' : 'break',
          badge: '',
          label: slot.label,
          start: slot.start,
          end: slot.end,
          subject: slot.label,
          teacher: '',
          room: '',
          free: false,
          period: null,
        };
      }
      const lessons = cell.get(`${d.day}-${slot.period}`)?.lessons ?? [];
      const names = lessons.map(
        l => subject.get(l.subjectId)?.subjectName ?? 'Subject',
      );
      const who = lessons
        .map(l => {
          const id = l.teacherId ?? subject.get(l.subjectId)?.teacherId ?? null;
          return id ? teacher.get(id) ?? '' : '';
        })
        .filter(Boolean);
      return {
        key,
        kind: 'period',
        badge: `P${slot.period}`,
        label: slot.label,
        start: slot.start,
        end: slot.end,
        subject: names.length ? names.join(' / ') : 'Free period',
        teacher: who.join(' / '),
        room: lessons.find(l => l.room)?.room ?? '',
        free: names.length === 0,
        period: slot.period,
        leave: shown
          ? grid.leaves?.periods.find(
              l =>
                l.date === dateOfDay(shown, d.day) && l.period === slot.period,
            )
          : undefined,
      };
    });
    const periods = lines.filter(l => l.kind === 'period');
    return {
      day: d.day,
      name: d.name,
      short: d.name.slice(0, 3),
      lines,
      periods: periods.length,
      filled: periods.filter(l => !l.free).length,
      start: slots[0]?.start ?? '',
      end: slots[slots.length - 1]?.end ?? '',
    };
  });

  return {
    days,
    subjects: grid.allotments
      .map(a => ({
        name: a.subjectName,
        teacher: a.teacherId ? teacher.get(a.teacherId) ?? '' : '',
        perWeek: a.periodsPerWeek,
      }))
      .sort((a, b) => b.perWeek - a.perWeek),
  };
}

const FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The month and year the week of `iso` is in, by its Monday (the way the week is numbered): "December 2026". */
export function monthTitle(iso: string): string {
  const monday = dateOfDay(iso, 1);
  return `${FULL_MONTHS[Number(monday.slice(5, 7)) - 1]} ${monday.slice(0, 4)}`;
}

/** The Monday-to-Sunday dates of the week of `iso`: "7 – 13 Dec", or "30 Nov – 6 Dec" over a month end. */
export function weekRangeLabel(iso: string): string {
  const monday = dateOfDay(iso, 1);
  const sunday = dateOfDay(iso, 7);
  return monday.slice(5, 7) === sunday.slice(5, 7)
    ? `${Number(monday.slice(8))} – ${shortDay(sunday)}`
    : `${shortDay(monday)} – ${shortDay(sunday)}`;
}
