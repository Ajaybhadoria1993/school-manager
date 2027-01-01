/**
 * The website's menu (FrontEnd-React/src/components/layout/nav-config.ts), with
 * the same rules for who sees what. A page the app does not have yet opens a
 * "coming soon" page. The server checks every request again. Adding a person is
 * a button on their list (Students, Teachers, Staff), not a page of its own (2026-12-07).
 */
import type { AuthUser, UserRole } from '@/core/session/types';
import type { Tone } from '@/core/theme/theme';
import {
  can,
  canOnSchool,
  FULL_ACCESS_ROLES,
  isDriver,
  maySubscribe,
} from '@/core/utils/permissions';
import { decidesRequests } from '@/features/requests/model';
import type { IconName } from '@/shared/ui/Icon';

export type MenuGroup =
  | 'Teaching'
  | 'People'
  | 'Academics'
  | 'Attendance and leave'
  | 'Money and transport'
  | 'Office'
  | 'School setup'
  | 'My work';

export interface MenuEntry {
  /** The page's full name. */
  title: string;
  /** The short word under the tile. */
  label: string;
  icon: IconName;
  tone: Tone;
  group: MenuGroup;
  roles: UserRole[];
  permission?: string[];
  schoolWide?: boolean;
  ofClass?: boolean;
  teachersOnly?: boolean;
  /** Not for a teacher who has this key: their own page lists what this one does. */
  teachersHaveOwn?: string;
  /** Not for whoever has this key on the whole school: another page of theirs has this and more. */
  unless?: string;
  /** Shows how many leaves wait for an answer. */
  countsLeaves?: boolean;
  /** Only who answers change requests (docs/requests.md). */
  decidersOnly?: boolean;
  /** For whoever pays the subscription (maySubscribe), whatever their role. */
  subscribers?: boolean;
  /** Only a person the school gave a school bus (teacher or staff). */
  ridersOnly?: boolean;
}

const HEADS: UserRole[] = ['school_admin', 'principal'];
const EMPLOYED: UserRole[] = [
  'teacher',
  'principal',
  'accountant',
  'receptionist',
  'management',
  'staff',
];

type Extra = Partial<
  Pick<
    MenuEntry,
    | 'permission'
    | 'schoolWide'
    | 'ofClass'
    | 'teachersOnly'
    | 'teachersHaveOwn'
    | 'unless'
    | 'countsLeaves'
    | 'decidersOnly'
    | 'subscribers'
    | 'ridersOnly'
  >
>;

const entry = (
  group: MenuGroup,
  title: string,
  label: string,
  icon: IconName,
  tone: Tone,
  roles: UserRole[],
  extra: Extra = {},
): MenuEntry => ({ group, title, label, icon, tone, roles, ...extra });

const school = (...permission: string[]): Extra => ({
  permission,
  schoolWide: true,
});

export const MENU: MenuEntry[] = [
  entry('Teaching', 'My class', 'My class', 'users', 'blue', ['teacher']),
  entry(
    'Teaching',
    'Class attendance',
    'Attendance',
    'usercheck',
    'blue',
    ['teacher'],
    { ofClass: true },
  ),
  entry('Teaching', 'CW & Homework', 'CW & HW', 'book', 'amber', [], {
    permission: ['classwork.view'],
  }),
  entry('Teaching', 'My exams', 'Exams', 'file', 'violet', [], {
    permission: ['exams.view'],
    teachersOnly: true,
  }),
  // "Add marks" (2026-12-31, the owner: a name that says it): each teacher writes the marks of their own subjects. The key stays Result.
  entry('Teaching', 'Result', 'Add marks', 'award', 'green', [], {
    permission: ['exams.view'],
    teachersOnly: true,
  }),
  // The class they are the class teacher of (2026-12-31): which teacher has given the marks, and each child's marksheet.
  entry('Teaching', 'Class result', 'Class result', 'grid', 'violet', [], {
    permission: ['exams.view'],
    teachersOnly: true,
    ofClass: true,
  }),
  entry('Teaching', 'Class tests', 'Class tests', 'pencil', 'sky', [], {
    permission: ['classwork.view'],
    teachersOnly: true,
  }),
  entry('Teaching', 'Feedback', 'Feedback', 'chat', 'violet', ['teacher']),
  entry('Teaching', 'Syllabus & Target', 'Syllabus & Target', 'chart', 'blue', [], {
    permission: ['classwork.view'],
    teachersOnly: true,
  }),

  entry(
    'People',
    'Students',
    'Students',
    'users',
    'blue',
    HEADS,
    school('students.view'),
  ),
  entry(
    'People',
    'Teachers',
    'Teachers',
    'user',
    'violet',
    HEADS,
    school('teachers.view'),
  ),
  entry(
    'People',
    'Staff',
    'Staff',
    'userplus',
    'sky',
    HEADS,
    school('staff.view'),
  ),
  // Who of the teachers and staff signed in, and how long they used the software (2026-12-13).
  entry('People', 'Login activity', 'Logins', 'activity', 'green', HEADS, school('loginactivity.view')),
  entry(
    'People',
    'Inquiries',
    'Inquiries',
    'chat',
    'amber',
    HEADS,
    school('inquiries.view'),
  ),
  // What the teachers wrote about children (2026-12-18, docs/feedback.md): every note, newest first.
  entry('People', 'Feedback Inbox', 'Feedback', 'chat', 'violet', HEADS, school('feedback.view')),
  // Change requests (2026-12-08, docs/requests.md): the newest on top; the principal too when the admin allows it.
  entry('People', 'Requests', 'Requests', 'lock', 'red', HEADS, {
    decidersOnly: true,
    ...school('requests.decide'),
  }),

  entry(
    'Academics',
    'Classes',
    'Classes',
    'school',
    'amber',
    HEADS,
    school('classes.view'),
  ),
  entry(
    'Academics',
    'School timings',
    'School timing',
    'clock',
    'sky',
    HEADS,
    school('timetable.edit'),
  ),
  entry(
    'Academics',
    'Class timetables',
    'Class timetable',
    'grid',
    'blue',
    HEADS,
    school('timetable.edit'),
  ),
  entry(
    'Academics',
    'Teacher timetable',
    'Teacher timetable',
    'users',
    'violet',
    HEADS,
    school('timetable.edit'),
  ),
  entry(
    'Academics',
    'Exam timetable',
    'Exam timetable',
    'file',
    'amber',
    HEADS,
    school('timetable.edit'),
  ),
  entry(
    'Academics',
    'Exam',
    'Exams',
    'file',
    'amber',
    HEADS,
    school('exams.manage'),
  ),
  entry(
    'Academics',
    'School class tests',
    'Class tests',
    'pencil',
    'sky',
    HEADS,
    { ...school('classtests.view'), teachersHaveOwn: 'classwork.view' },
  ),
  entry(
    'Academics',
    'School results',
    'Results',
    'award',
    'green',
    HEADS,
    school('exams.manage'),
  ),
  entry(
    'Academics',
    'Teacher Daily Report',
    'Daily report',
    'book',
    'violet',
    HEADS,
    { permission: ['progress.view'] },
  ),
  entry('Academics', 'Syllabus', 'Syllabus', 'file', 'sky', HEADS, {
    permission: ['progress.view'],
  }),
  entry('Academics', 'Teacher targets', 'Targets', 'chart', 'green', HEADS, {
    permission: ['progress.view'],
  }),

  entry(
    'Attendance and leave',
    'Student attendance',
    'Students',
    'usercheck',
    'blue',
    HEADS,
    school('attendance.view'),
  ),
  entry(
    'Attendance and leave',
    'Teacher attendance',
    'Teachers',
    'usercheck',
    'violet',
    HEADS,
    school('attendance.teachers'),
  ),
  entry(
    'Attendance and leave',
    'Staff attendance',
    'Staff',
    'usercheck',
    'sky',
    HEADS,
    school('attendance.staff'),
  ),
  entry(
    'Attendance and leave',
    'QR attendance',
    'QR code',
    'qr',
    'blue',
    HEADS,
    school('attendance.qr'),
  ),
  // How many days of leave a year are paid for teachers and staff (2026-12-23; the web's Attendance > Paid leave).
  entry(
    'Attendance and leave',
    'Paid leave',
    'Paid leave',
    'cal',
    'green',
    HEADS,
    school('attendance.paidLeave'),
  ),
  // Every leave the school answers on one page (2026-12-30, the owner): the students', the teachers' and the staff's, each a tab.
  entry('Attendance and leave', 'Leave', 'Leave', 'mail', 'amber', HEADS, {
    ...school('staffleaves.view'),
    countsLeaves: true,
  }),
  // The same page for one who sees only the children's: a class teacher, their classes'.
  entry(
    'Attendance and leave',
    'Student leave',
    'Student leave',
    'mail',
    'amber',
    [],
    {
      permission: ['leaves.view'],
      unless: 'staffleaves.view',
      countsLeaves: true,
    },
  ),
  // Who is away on a day, and a free teacher for each of their periods.
  entry(
    'Attendance and leave',
    'Arrangements',
    'Arrangements',
    'swap',
    'violet',
    HEADS,
    school('timetable.edit'),
  ),
  entry(
    'Attendance and leave',
    'Student pickup',
    'Pickup',
    'usercheck',
    'green',
    HEADS,
    school('pickup.view', 'pickup.register'),
  ),

  entry(
    'Money and transport',
    'Fee structure',
    'Fee structure',
    'card',
    'violet',
    HEADS,
    school('fees.view'),
  ),
  entry(
    'Money and transport',
    'Student fees',
    'Fees',
    'rupee',
    'green',
    HEADS,
    school('fees.collect', 'fees.manage'),
  ),
  entry(
    'Money and transport',
    'Expenses',
    'Expenses',
    'card',
    'red',
    HEADS,
    school('expenses.view', 'expenses.manage'),
  ),
  entry(
    'Money and transport',
    'Payroll',
    'Payroll',
    'rupee',
    'blue',
    HEADS,
    school('payroll.view', 'payroll.manage'),
  ),
  entry(
    'Money and transport',
    'Day book',
    'Day book',
    'book',
    'violet',
    HEADS,
    school('accounts.reports'),
  ),
  entry(
    'Money and transport',
    'Events & functions',
    'Events',
    'cal',
    'amber',
    HEADS,
    school('events.view', 'events.collect', 'events.manage'),
  ),
  entry(
    'Money and transport',
    'Vehicles',
    'Vehicles',
    'bus',
    'amber',
    HEADS,
    school('transport.view'),
  ),
  entry(
    'Money and transport',
    'Drivers',
    'Drivers',
    'user',
    'sky',
    HEADS,
    school('transport.view'),
  ),
  entry(
    'Money and transport',
    'Routes',
    'Routes',
    'swap',
    'blue',
    HEADS,
    school('transport.view'),
  ),
  entry(
    'Money and transport',
    'Live tracking',
    'Tracking',
    'bus',
    'sky',
    HEADS,
    school('transport.view'),
  ),

  entry(
    'Office',
    'Letters',
    'Letters',
    'mail',
    'violet',
    HEADS,
    school('letters.view'),
  ),
  entry(
    'Office',
    'Documents',
    'Documents',
    'folder',
    'sky',
    HEADS,
    school('documents.view'),
  ),
  entry(
    'Office',
    'Document status',
    'Papers',
    'folder',
    'green',
    HEADS,
    school('students.view', 'teachers.view', 'staff.view'),
  ),

  entry(
    'School setup',
    'Academic years',
    'Years',
    'cal',
    'blue',
    HEADS,
    school('years.manage'),
  ),
  entry(
    'School setup',
    'Promotion',
    'Promotion',
    'rocket',
    'violet',
    HEADS,
    school('promotion.manage'),
  ),
  entry('School setup', 'Permissions', 'Permissions', 'shield', 'green', [
    'school_admin',
  ]),
  entry(
    'School setup',
    'Subscription',
    'Subscription',
    'card',
    'amber',
    ['school_admin'],
    { subscribers: true },
  ),

  entry('My work', 'My bus', 'My bus', 'bus', 'amber', EMPLOYED, {
    ridersOnly: true,
  }),
  entry('My work', 'My leave', 'My leave', 'file', 'sky', EMPLOYED),
  entry('My work', 'My letters', 'My letters', 'mail', 'violet', EMPLOYED),
  entry('My work', 'My documents', 'My documents', 'folder', 'green', EMPLOYED),
  entry('My work', 'My salary', 'My salary', 'rupee', 'blue', [
    'teacher',
    'accountant',
    'receptionist',
    'management',
    'staff',
  ]),
];

export function menuVisible(
  item: MenuEntry,
  user: AuthUser,
  own: { hasBus?: boolean } = {},
): boolean {
  if (item.ridersOnly && !own.hasBus) {
    return false;
  }
  // A driver has no leave, letters, documents or salary pages here.
  if (item.group === 'My work' && isDriver(user)) {
    return false;
  }
  if (item.decidersOnly && !decidesRequests(user)) {
    return false;
  }
  if (item.subscribers) {
    return maySubscribe(user);
  }
  if (item.ofClass && !user.holdsClass) {
    return false;
  }
  if (item.teachersOnly && user.role !== 'teacher') {
    return false;
  }
  if (item.teachersHaveOwn && user.role === 'teacher' && can(user, item.teachersHaveOwn)) {
    return false;
  }
  if (item.unless && canOnSchool(user, item.unless)) {
    return false;
  }
  if (item.roles.includes(user.role)) {
    return true;
  }
  if (
    !item.permission ||
    user.role === 'super_admin' ||
    FULL_ACCESS_ROLES.includes(user.role)
  ) {
    return false;
  }
  return item.schoolWide
    ? canOnSchool(user, ...item.permission)
    : can(user, ...item.permission);
}

/** Whether this person has a page of this name. */
export const seesPage = (user: AuthUser, title: string) =>
  MENU.some(item => item.title === title && menuVisible(item, user));

/** The page where this person answers leave: one who sees only the children's has it as Student leave. */
export const leavePageOf = (user: AuthUser) =>
  canOnSchool(user, 'staffleaves.view') ? 'Leave' : 'Student leave';

/** The person's pages under their headings; empty headings are left out. */
export function menuFor(user: AuthUser, own: { hasBus?: boolean } = {}) {
  const groups = new Map<MenuGroup, MenuEntry[]>();
  for (const item of MENU) {
    if (menuVisible(item, user, own)) {
      groups.set(item.group, [...(groups.get(item.group) ?? []), item]);
    }
  }
  return [...groups].map(([group, entries]) => ({ group, entries }));
}

/** A staff member's pages that their school gave them (not their own leave and papers). */
export const allowedForYou = (user: AuthUser) =>
  MENU.filter(item => item.group !== 'My work' && menuVisible(item, user));

/** A page as the menu draws it, for a home that shows it too. */
export function menuEntry(title: string): MenuEntry {
  const found = MENU.find(e => e.title === title);
  if (!found) {
    throw new Error(`${title} is not in the menu`);
  }
  return found;
}
