/** Classes, academic years and promotion (the website's Academics and School setup menus). */
import { dot, fullDay, plural, sentence } from '../format';
import { read } from '../http';
import type { PageDef } from '../types';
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

export const classes: PageDef = {
  title: 'Classes',
  area: 'academics',
  search: 'Search classes',
  async load() {
    const s = await read<Structure>('/academics/structure');
    const sections = s.departments.map(dep => ({
      title: dep.name,
      empty: 'No classes in this department.',
      rows: s.classes
        .filter(c => c.departmentId === dep.id)
        .map(c => ({
          id: c.id,
          title: c.name,
          sub: dot(
            plural(c.sections.length, 'section'),
            c.capacity ? `${c.capacity} seats` : '',
          ),
          details: c.sections.map(
            sec =>
              [
                `Section ${sec.name}`,
                dot(sec.room, sec.capacity ? `${sec.capacity} seats` : ''),
              ] as [string, string],
          ),
        })),
    }));
    const loose = s.classes.filter(
      c => !s.departments.some(d => d.id === c.departmentId),
    );
    if (loose.length) {
      sections.push({
        title: 'Other classes',
        empty: '',
        rows: loose.map(c => ({
          id: c.id,
          title: c.name,
          sub: plural(c.sections.length, 'section'),
          details: [],
        })),
      });
    }
    return {
      note: s.academicYear ? `Academic year ${s.academicYear.name}` : undefined,
      stats: [
        { value: s.totals.departments, label: 'Departments', tone: 'violet' },
        { value: s.totals.classes, label: 'Classes', tone: 'blue' },
        { value: s.totals.sections, label: 'Sections', tone: 'green' },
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
