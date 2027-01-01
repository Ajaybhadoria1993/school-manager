/** Fee structure and student fees (Money menu). */
import { initialsOf } from '@/core/utils/dates';
import {
  askLateFine,
  askReminder,
  askSections,
  type FeeStructure,
} from '@/features/accounts/feeAsks';
import { dot, plural, rupees } from '../format';
import { read } from '../http';
import type { PageDef } from '../types';

const structure = () => read<FeeStructure>('/fees/structure');

export const feeStructure: PageDef = {
  title: 'Fee structure',
  area: 'fees',
  search: 'Search classes',
  // The school's own rules for every class; a class's fees are changed on its own screen.
  action: () => [
    {
      label: 'Late fine',
      icon: 'clock',
      needs: ['fees.manage'],
      ask: async () => askLateFine((await structure()).lateFine),
    },
    {
      label: 'Fee reminder',
      icon: 'bell',
      needs: ['fees.manage'],
      ask: async () => askReminder((await structure()).reminder),
    },
    {
      label: 'Edit sections',
      icon: 'folder',
      needs: ['fees.manage'],
      ask: async () => askSections((await structure()).sections),
    },
  ],
  async load() {
    const s = await structure();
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
            classFees: { id: c.id, name: c.name },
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
  serverSearch: true,
  picks: () => [
    {
      key: 'classId',
      all: 'All classes',
      load: async () =>
        (await read<FeeList>('/fees/students')).classes.map(c => ({
          id: c.id,
          name: c.name,
        })),
    },
    // As in the website's Show box (2027-01-01): what they pay differs.
    {
      key: 'mark',
      all: 'All students',
      load: async () => [
        { id: 'rte', name: 'RTE' },
        { id: 'bpl', name: 'BPL' },
        { id: 'hosteler', name: 'Hostelers' },
        { id: 'tuition', name: 'Tuition only' },
      ],
    },
  ],
  async load({ tab, page, search, picked }) {
    const f = await read<FeeList>('/fees/students', {
      show: tab,
      mark: picked.mark,
      page,
      classId: picked.classId,
      q: search || undefined,
    });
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
                studentId: s.studentId,
                title: s.name,
                lead: initialsOf(s.name),
                sub: dot(s.classLabel, s.admissionNumber),
                tag:
                  s.due > 0 || s.previousDue > 0
                    ? `${rupees(s.due + s.previousDue)} due`
                    : s.total > 0
                    ? 'Paid'
                    : 'No fees set',
                tone:
                  s.late > 0
                    ? 'red'
                    : s.due > 0 || s.previousDue > 0
                    ? 'amber'
                    : s.total > 0
                    ? 'green'
                    : 'grey',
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
                // A class with nobody in it has paid nothing.
                tag:
                  c.students === 0
                    ? undefined
                    : c.due > 0
                    ? `${rupees(c.due)} due`
                    : c.total > 0
                    ? 'Paid'
                    : 'No fees set',
                tone:
                  c.dueNow > 0 || c.due > 0
                    ? 'amber'
                    : c.total > 0
                    ? 'green'
                    : 'grey',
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
