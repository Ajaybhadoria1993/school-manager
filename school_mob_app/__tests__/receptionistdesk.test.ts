/** The receptionist's phone (2026-12-06): what More lists with the desk the school was given, and what is left out of it. */
import { menuFor } from '@/features/more/menu';
import { tabsFor } from '@/navigation/tabs';
import { appKindOf } from '@/core/utils/permissions';
import type { AuthUser } from '@/core/session/types';

const DESK = [
  'students.view',
  'students.add',
  'teachers.view',
  'teachers.add',
  'staff.view',
  'inquiries.view',
  'inquiries.manage',
  'attendance.view',
  'attendance.teachers',
  'attendance.staff',
  'transport.view',
  'fees.view',
  'fees.collect',
  'staff.add',
  'documents.view',
  'letters.view',
  'letters.manage',
  'timetable.edit',
  'calendar.view',
];
const desk = (extra: Partial<AuthUser> = {}) =>
  ({ id: 'u1', name: 'Sunita', role: 'receptionist', tenantId: 's1', permissions: DESK, ...extra } as AuthUser);
const titles = (user: AuthUser) =>
  menuFor(user).map(g => [g.group, g.entries.map(e => e.title)] as const);

describe('the receptionist on the phone', () => {
  it('has the staff tabs: Home, Leave, Chat, Calendar, More', () => {
    const user = desk();
    expect(tabsFor(appKindOf(user), user).map(t => t.label)).toEqual([
      'Home',
      'Leave',
      'Chat',
      'Calendar',
      'More',
    ]);
  });

  it('finds her whole desk under More, and none of the school setup', () => {
    const all = titles(desk()).flatMap(([, list]) => list);
    for (const page of [
      'Students',
      'Teachers',
      'Staff',
      'Inquiries',
      'Document status',
      'Letters',
      'School timings',
      'Class timetables',
      'Teacher timetable',
      'Exam timetable',
      'My leave',
    ]) {
      expect(all).toContain(page);
    }
    for (const page of ['Permissions', 'Academic years', 'Subscription']) {
      expect(all).not.toContain(page);
    }
  });

  it('the school admin also finds Inquiries, to read them', () => {
    const admin = { ...desk(), role: 'school_admin' } as AuthUser;
    const all = titles(admin).flatMap(([, list]) => list);
    expect(all).toContain('Inquiries');
  });

  it('adds people from their list: no Add student or Add teacher tile of its own (2026-12-07)', () => {
    const all = titles(desk()).flatMap(([, list]) => list);
    expect(all).not.toContain('Add student');
    expect(all).not.toContain('Add teacher');
  });

  it('a receptionist whose school took the desk away sees no Students or Inquiries', () => {
    const none = desk({ permissions: ['calendar.view'] });
    const all = titles(none).flatMap(([, list]) => list);
    expect(all).not.toContain('Students');
    expect(all).not.toContain('Inquiries');
  });
});
