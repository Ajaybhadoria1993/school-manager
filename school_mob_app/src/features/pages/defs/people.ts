/** Teachers and Staff: who works at the school (the website's People menu). */
import { initialsOf } from '@/core/utils/dates';
import { dot, fullDay, plural } from '../format';
import { ownLines, readOwnFields, type OwnAnswers } from '../ownFields';
import { read } from '../http';
import { ApiEndpoints } from '@/core/network/endpoints';
import { askPersonBus } from '@/features/personbus/asks';
import { loginActions, type PersonLogin } from '@/features/teachers/loginAsks';
import type { PageDef, PRow } from '../types';

interface TeacherItem {
  id: string;
  name: string;
  /** Asked for with `photos: '1'` (2026-12-27). */
  photo?: string | null;
  mobile: string | null;
  email: string | null;
  employeeCode: string | null;
  designation: string | null;
  qualification: string | null;
  experienceYears: number | null;
  joiningDate: string | null;
  dateOfBirth?: string | null;
  custom?: OwnAnswers;
  isActive: boolean;
  load?: { sections: number; periodsAllotted: number };
  login: PersonLogin | null;
  /** Also on the Staff list (a Director who teaches). */
  onStaff?: boolean;
  classTeacherOf?: string[];
  assignments?: { label: string; subjectNames: string[] }[];
}

interface TeacherSummary {
  teaching: number;
  classTeachers: number;
  withoutClasses: number;
  left: number;
}

const loginWord = (login: TeacherItem['login']) =>
  !login
    ? 'No login'
    : login.pending
    ? 'Invited'
    : login.isActive
    ? 'Login'
    : 'Login off';

export const teachers: PageDef = {
  title: 'Teachers',
  area: 'staff',
  tabs: [
    { key: 'active', label: 'Teaching' },
    { key: 'inactive', label: 'Left' },
  ],
  search: 'Search teachers',
  action: () => ({
    label: 'Add teacher',
    icon: 'plus',
    needs: ['teachers.add'],
    route: 'AddTeacher',
  }),
  async load({ tab }) {
    const [list, summary, own] = await Promise.all([
      read<{ items: TeacherItem[] }>('/staff/teachers', {
        status: tab,
        photos: '1',
      }),
      read<TeacherSummary>('/staff/teachers/summary'),
      readOwnFields('/staff/teachers/settings'),
    ]);
    const rows: PRow[] = list.items.map(t => ({
      id: t.id,
      title: t.name,
      lead: initialsOf(t.name),
      photo: t.photo ?? null,
      sub: dot(
        t.designation,
        t.employeeCode,
        t.classTeacherOf?.length
          ? `Class teacher ${t.classTeacherOf.join(', ')}`
          : '',
      ),
      attendance: {
        kind: 'teacher',
        id: t.id,
        name: t.name,
        needs: ['attendance.teachers'],
      },
      documents: {
        base: ApiEndpoints.teacherDocuments(t.id),
        name: t.name,
        needs: ['teachers.add', 'teachers.edit'],
      },
      actions: t.isActive
        ? [
            {
              label: 'School bus',
              icon: 'bus',
              needs: ['teachers.add', 'teachers.edit'],
              ask: () => askPersonBus('teacher', t.id, t.name),
            },
            // Someone on the Staff list without a teacher login signs in from there (the website gives none here).
            ...loginActions('teacher', {
              id: t.id,
              name: t.name,
              email: t.login?.email ?? t.email,
              login: t.login,
              active: t.isActive,
              onStaffOnly: !!t.onStaff && !t.login,
            }),
          ]
        : undefined,
      tag: loginWord(t.login),
      tone: !t.login
        ? 'grey'
        : t.login.pending
        ? 'amber'
        : t.login.isActive
        ? 'green'
        : 'red',
      details: [
        ...([
          ['Mobile', t.mobile ?? ''],
          ['Email', t.email ?? ''],
          ['Qualification', t.qualification ?? ''],
          [
            'Experience',
            t.experienceYears != null ? plural(t.experienceYears, 'year') : '',
          ],
          ['Joined', fullDay(t.joiningDate)],
          ['Date of birth', fullDay(t.dateOfBirth ?? null)],
          [
            'Teaching',
            t.load
              ? dot(
                  plural(t.load.sections, 'class'),
                  plural(t.load.periodsAllotted, 'period'),
                )
              : '',
          ],
          ...(t.assignments ?? []).map(
            a => [a.label, a.subjectNames.join(', ')] as [string, string],
          ),
        ].filter(([, v]) => v) as [string, string][]),
        ...ownLines(own, t.custom),
      ],
    }));
    return {
      stats: [
        { value: summary.teaching, label: 'Teaching', tone: 'blue' },
        {
          value: summary.classTeachers,
          label: 'Class teachers',
          tone: 'green',
        },
        { value: summary.withoutClasses, label: 'No class', tone: 'amber' },
        { value: summary.left, label: 'Left', tone: 'grey' },
      ],
      sections: [
        {
          rows,
          empty: tab === 'active' ? 'No teachers yet.' : 'Nobody has left.',
        },
      ],
    };
  },
};

interface StaffItem {
  id: string;
  name: string;
  /** Asked for with `photos: '1'` (2026-12-27). */
  photo?: string | null;
  roleLabel: string;
  /** Their number when more than one holds their post. */
  postNumber?: { n: number; of: number } | null;
  mobile: string | null;
  email: string | null;
  designation: string | null;
  employeeCode: string | null;
  joiningDate: string | null;
  gender?: string | null;
  dateOfBirth?: string | null;
  address?: {
    line1: string | null;
    city: string | null;
    state: string | null;
    pincode: string | null;
  };
  custom?: OwnAnswers;
  alsoTeacher: boolean;
  status: 'invited' | 'active' | 'inactive';
  login?: PersonLogin | null;
}

export const staff: PageDef = {
  title: 'Staff',
  area: 'staff',
  tabs: [
    { key: 'active', label: 'Active' },
    { key: 'invited', label: 'Invited' },
    { key: 'inactive', label: 'Left' },
  ],
  search: 'Search staff',
  action: () => ({
    label: 'Add staff',
    icon: 'plus',
    needs: ['staff.add'],
    route: 'AddStaff',
  }),
  async load({ tab }) {
    const [list, own] = await Promise.all([
      read<{ items: StaffItem[]; counts: Record<string, number> }>(
        '/staff/members',
        { status: tab, photos: '1' },
      ),
      readOwnFields('/staff/members/settings'),
    ]);
    return {
      stats: [
        { value: list.counts.active ?? 0, label: 'Active', tone: 'green' },
        { value: list.counts.invited ?? 0, label: 'Invited', tone: 'amber' },
        { value: list.counts.inactive ?? 0, label: 'Left', tone: 'grey' },
      ],
      sections: [
        {
          empty: 'No staff here.',
          rows: list.items.map(s => ({
            id: s.id,
            title: s.name,
            lead: initialsOf(s.name),
            photo: s.photo ?? null,
            attendance: {
              kind: 'staff',
              id: s.id,
              name: s.name,
              needs: ['attendance.staff'],
            },
            documents: {
              base: ApiEndpoints.staffDocuments(s.id),
              name: s.name,
              needs: ['staff.add', 'staff.edit'],
            },
            actions:
              s.status === 'inactive'
                ? undefined
                : [
                    {
                      label: 'School bus',
                      icon: 'bus',
                      needs: ['staff.add', 'staff.edit'],
                      ask: () => askPersonBus('staff', s.id, s.name),
                    },
                    ...loginActions('staff', {
                      id: s.id,
                      name: s.name,
                      email: s.login?.email ?? s.email,
                      login: s.login ?? null,
                      active: true,
                    }),
                  ],
            sub: dot(
              s.postNumber
                ? `${s.roleLabel} ${s.postNumber.n} of ${s.postNumber.of}`
                : s.roleLabel,
              s.mobile,
            ),
            tag:
              s.status === 'active'
                ? 'Active'
                : s.status === 'invited'
                ? 'Invited'
                : 'Left',
            tone:
              s.status === 'active'
                ? 'green'
                : s.status === 'invited'
                ? 'amber'
                : 'grey',
            details: [
              ...([
                ['Email', s.email ?? ''],
                ['Designation', s.designation ?? ''],
                ['Employee code', s.employeeCode ?? ''],
                ['Joined', fullDay(s.joiningDate)],
                ['Also teaches', s.alsoTeacher ? 'Yes' : ''],
                ['Gender', s.gender ?? ''],
                ['Date of birth', fullDay(s.dateOfBirth ?? null)],
                [
                  'Address',
                  dot(
                    s.address?.line1,
                    s.address?.city,
                    s.address?.state,
                    s.address?.pincode,
                  ),
                ],
              ].filter(([, v]) => v) as [string, string][]),
              ...ownLines(own, s.custom),
            ],
          })),
        },
      ],
    };
  },
};
