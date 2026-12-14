import { roomName } from '@/core/utils/room';
import type { ChildTimetable } from '../child/types';

export interface Slot {
  key: string;
  period: number | null;
  start: string;
  end: string;
  /** The subject (or two, for a split class), or what the break is called. */
  title: string;
  who: string;
}

/** The day the list opens on: today when the school has it, else the first. */
export function openDay(table: ChildTimetable, today: string): number {
  const weekday = 'Sun Mon Tue Wed Thu Fri Sat'.split(' ')[
    new Date(`${today}T00:00:00Z`).getUTCDay()
  ];
  const found = table.days.find(d => d.name.startsWith(weekday));
  return (found ?? table.days[0]).day;
}

export function slotsOf(table: ChildTimetable, day: number): Slot[] {
  const subject = new Map(table.allotments.map(a => [a.subjectId, a]));
  const teacher = new Map(table.teachers.map(t => [t.id, t.name]));
  return (table.days.find(d => d.day === day)?.slots ?? []).map((slot, i) => {
    const lessons =
      slot.period === null
        ? []
        : table.cells.find(c => c.day === day && c.period === slot.period)
            ?.lessons ?? [];
    const names = lessons.map(
      l => subject.get(l.subjectId)?.subjectName ?? 'Subject',
    );
    const who = lessons.map(l => {
      const id = l.teacherId ?? subject.get(l.subjectId)?.teacherId;
      return [id ? teacher.get(id) : null, l.room ? roomName(l.room) : null]
        .filter(Boolean)
        .join(', ');
    });
    return {
      key: `${day}-${i}`,
      period: slot.period,
      start: slot.start,
      end: slot.end,
      title:
        names.join(' / ') || (slot.period === null ? slot.label : 'No subject'),
      who: who.filter(Boolean).join(' / '),
    };
  });
}
