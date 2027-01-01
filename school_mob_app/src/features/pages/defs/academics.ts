/** Classes, academic years and promotion (the website's Academics and School setup menus). */
import { dot, fullDay, plural, sentence } from '../format';
import { read } from '../http';
import type { PageDef, PRow } from '../types';
import { classLabel } from '@/features/students/model';

interface Structure {
  academicYear: { name: string } | null;
  departments: { id: string; name: string; classCount: number }[];
  classes: {
    id: string;
    name: string;
    departmentId: string | null;
    capacity: number | null;
    sections: {
      id: string;
      name: string;
      capacity: number | null;
      room: string | null;
    }[];
  }[];
  totals: {
    departments: number;
    classes: number;
    sections: number;
    seats?: number;
  };
}

const seatsText = (n: number | null) => (n ? `${n} seats` : '');
/** "12" is read as "Room 12"; any other name stands as it was written. */
const roomText = (room?: string | null) =>
  room && /^\d+$/.test(room) ? `Room ${room}` : room;

/** A class with one section is just the class, its seats and room its own; two or more are named: Section A, Section B (as on the website). */
const classRow = (c: Structure['classes'][number]): PRow => {
  const split = c.sections.length > 1;
  const only = split ? undefined : c.sections[0];
  return {
    id: c.id,
    title: c.name,
    sub: dot(
      split ? plural(c.sections.length, 'section') : '',
      seatsText(only?.capacity ?? c.capacity),
      roomText(only?.room),
    ),
    details: split
      ? c.sections.map((sec): [string, string] => [
          `Section ${sec.name}`,
          dot(roomText(sec.room), seatsText(sec.capacity)),
        ])
      : [],
  };
};

export const classes: PageDef = {
  title: 'Classes',
  area: 'academics',
  search: 'Search classes',
  async load() {
    const s = await read<Structure>('/academics/structure');
    const sections = s.departments.map(dep => ({
      title: dep.name,
      empty: 'No classes in this department.',
      rows: s.classes.filter(c => c.departmentId === dep.id).map(classRow),
    }));
    const loose = s.classes.filter(
      c => !s.departments.some(d => d.id === c.departmentId),
    );
    if (loose.length) {
      sections.push({
        title: 'Other classes',
        empty: '',
        rows: loose.map(classRow),
      });
    }
    // Only the sections of classes split into two or more are counted.
    const split = s.classes.reduce(
      (n, c) => n + (c.sections.length > 1 ? c.sections.length : 0),
      0,
    );
    return {
      note: s.academicYear ? `Academic year ${s.academicYear.name}` : undefined,
      stats: [
        { value: s.totals.departments, label: 'Departments', tone: 'violet' },
        { value: s.totals.classes, label: 'Classes', tone: 'blue' },
        ...(split
          ? [{ value: split, label: 'Sections', tone: 'green' as const }]
          : []),
      ],
      sections,
    };
  },
};

interface Year {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: 'pending' | 'active' | 'closed';
  activatedAt: string | null;
}

export const years: PageDef = {
  title: 'Academic years',
  area: 'academics',
  async load() {
    const list = await read<Year[]>('/academics/academic-years');
    return {
      sections: [
        {
          empty: 'No academic year yet.',
          rows: [...list]
            .sort((a, b) => b.startDate.localeCompare(a.startDate))
            .map(y => ({
              id: y.id,
              title: y.name,
              sub: `${fullDay(y.startDate)} – ${fullDay(y.endDate)}`,
              tag: sentence(y.status === 'pending' ? 'upcoming' : y.status),
              tone:
                y.status === 'active'
                  ? 'green'
                  : y.status === 'pending'
                  ? 'amber'
                  : 'grey',
            })),
        },
      ],
    };
  },
};

interface Pending {
  year: { name: string } | null;
  items: {
    studentId: string;
    name: string;
    admissionNumber: string;
    className: string;
    sectionName: string | null;
    sectionCount: number;
    nextClassName: string | null;
    percent: number | null;
  }[];
}

export const promotion: PageDef = {
  title: 'Promotion',
  area: 'students',
  search: 'Search students',
  async load() {
    const p = await read<Pending>('/students/promotions/pending');
    return {
      note: p.year
        ? `Results waiting for ${p.year.name}: students who are yet to be promoted.`
        : undefined,
      stats: [{ value: p.items.length, label: 'Waiting', tone: 'amber' }],
      sections: [
        {
          empty: 'Nobody is waiting for a result.',
          rows: p.items.map(i => ({
            id: i.studentId,
            studentId: i.studentId,
            title: i.name,
            sub: dot(
              i.admissionNumber,
              classLabel(i.className, i.sectionName, i.sectionCount),
              i.nextClassName ? `to ${i.nextClassName}` : '',
            ),
            tag: i.percent != null ? `${Math.round(i.percent)}%` : undefined,
            tone: 'blue',
          })),
        },
      ],
    };
  },
};
