/** Fee structure and student fees (Money menu). */
import { initialsOf } from '@/core/utils/dates';
import { dot, fullDay, plural, rupees } from '../format';
import { read } from '../http';
import type { PageDef } from '../types';

interface Structure {
  year: { name: string } | null;
  classes: {
    id: string;
    name: string;
    department: string | null;
    items: {
      id: string;
      name: string;
      group: string;
      amount: number;
      oldAmount: number;
      dueDate: string | null;
      optional: boolean;
    }[];
    totals: { yearly: number; newStudent: number; existingStudent: number };
  }[];
}

export const feeStructure: PageDef = {
  title: 'Fee structure',
  area: 'fees',
  search: 'Search classes',
  async load() {
    const s = await read<Structure>('/fees/structure');
    return {
      note: s.year ? `Academic year ${s.year.name}` : undefined,
      sections: [
        {
          empty: 'No fee is set yet.',
          rows: s.classes.map(c => ({
            id: c.id,
            title: c.name,
            sub: c.items.length
              ? dot(
                  `New student ${rupees(c.totals.newStudent)}`,
                  `Old ${rupees(c.totals.existingStudent)}`,
                )
              : 'No fee set',
            tag: c.items.length ? rupees(c.totals.yearly) : undefined,
            tone: 'green',
            details: c.items.map(
              i =>
                [
                  `${i.name}${i.optional ? ' (optional)' : ''}`,
                  dot(
                    rupees(i.amount),
                    i.dueDate ? `due ${fullDay(i.dueDate)}` : '',
                  ),
                ] as [string, string],
            ),
          })),
        },
      ],
    };
  },
};

interface FeeList {
  year: { name: string } | null;
  summary: {
    total: number;
    paid: number;
    due: number;
    dueNow: number;
    late: number;
    today: number;
    students: number;
  };
  classes: {
    id: string;
    name: string;
    students: number;
    total: number;
    paid: number;
    due: number;
    dueNow: number;
  }[];
  items:
    | {
        studentId: string;
        name: string;
        admissionNumber: string;
        classLabel: string;
        due: number;
        dueNow: number;
        late: number;
        previousDue: number;
        total: number;
        paid: number;
        left: boolean;
        guardian: { name: string; mobile: string | null } | null;
      }[]
    | null;
  count: number;
  page: number;
  pageSize: number;
}

export const studentFees: PageDef = {
  title: 'Student fees',
  area: 'fees',
  tabs: [
    { key: 'all', label: 'Classes' },
    { key: 'due', label: 'Due' },
    { key: 'late', label: 'Late' },
    { key: 'paid', label: 'Paid' },
    { key: 'left', label: 'Left' },
  ],
  search: 'Search students',
  async load({ tab, page }) {
    const f = await read<FeeList>('/fees/students', { show: tab, page });
    const students = f.items;
    return {
      note: f.year ? `Academic year ${f.year.name}` : undefined,
      stats: [
        { value: rupees(f.summary.paid), label: 'Collected', tone: 'green' },
        { value: rupees(f.summary.due), label: 'Due', tone: 'amber' },
        { value: rupees(f.summary.late), label: 'Late', tone: 'red' },
      ],
      hasMore: !!students && page * f.pageSize < f.count,
      sections: [
        students
          ? {
              empty: 'No student here.',
              rows: students.map(s => ({
                id: s.studentId,
                title: s.name,
                lead: initialsOf(s.name),
                sub: dot(s.classLabel, s.admissionNumber),
                tag:
                  s.due > 0 || s.previousDue > 0
                    ? `${rupees(s.due + s.previousDue)} due`
                    : 'Paid',
                tone:
                  s.late > 0
                    ? 'red'
                    : s.due > 0 || s.previousDue > 0
                    ? 'amber'
                    : 'green',
                collect: {
                  studentId: s.studentId,
                  name: s.name,
                  dueNow: s.dueNow,
                  mobile: s.guardian?.mobile ?? null,
                },
                details: [
                  ['Total fee', rupees(s.total)],
                  ['Paid', rupees(s.paid)],
                  ['Due now', rupees(s.dueNow)],
                  [
                    'Earlier years due',
                    s.previousDue ? rupees(s.previousDue) : '',
                  ],
                  [
                    'Parent',
                    s.guardian ? dot(s.guardian.name, s.guardian.mobile) : '',
                  ],
                ].filter(([, v]) => v) as [string, string][],
              })),
            }
          : {
              empty: 'No fee accounts yet.',
              rows: f.classes.map(c => ({
                id: c.id,
                title: c.name,
                sub: dot(
                  plural(c.students, 'student'),
                  `Collected ${rupees(c.paid)}`,
                ),
                tag: c.due > 0 ? `${rupees(c.due)} due` : 'Paid',
                tone: c.dueNow > 0 ? 'amber' : 'green',
                details: [
                  ['Total', rupees(c.total)],
                  ['Due now', rupees(c.dueNow)],
                ],
              })),
            },
      ],
    };
  },
};
