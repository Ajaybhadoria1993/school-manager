/**
 * What only the school admin had, given with a box (2026-12-20): the same rules as the website (More menu, and the ticks of Add staff).
 *
 * @format
 */

import type { AuthUser, UserRole } from '@/core/session/types';
import { menuFor } from '@/features/more/menu';
import { toggleAccess } from '@/features/staff/add/model';

const GIVEN = ['loginactivity.view', 'feedback.view', 'classtests.view', 'requests.decide'];
const person = (role: UserRole, permissions: string[]) =>
  ({ id: 'u1', name: 'A', role, permissions, schoolPermissions: permissions, decidesRequests: permissions.includes('requests.decide') } as unknown as AuthUser);
const titles = (user: AuthUser) => menuFor(user).flatMap(g => g.entries.map(i => i.title));

test('one of the staff sees the pages they were given, and none without', () => {
  expect(titles(person('staff', GIVEN))).toEqual(expect.arrayContaining(['Login activity', 'Feedback Inbox', 'Requests', 'School class tests']));
  for (const title of ['Login activity', 'Feedback Inbox', 'Requests', 'School class tests']) {
    expect(titles(person('staff', []))).not.toContain(title);
  }
});

test('a teacher with their own class tests page does not get the school one too', () => {
  expect(titles(person('teacher', GIVEN))).toContain('School class tests');
  expect(titles(person('teacher', [...GIVEN, 'classwork.view']))).not.toContain('School class tests');
});

test('a box that needs another that needs another ticks them all, and clearing takes them away', () => {
  const all = ['students.view', 'promotion.manage', 'promotion.approve', 'school.settings', 'payroll.view', 'payroll.manage', 'payroll.undo'];
  expect(toggleAccess([], 'promotion.approve', true, all)).toEqual(['students.view', 'promotion.manage', 'promotion.approve']);
  expect(toggleAccess(['students.view', 'promotion.manage', 'promotion.approve', 'school.settings'], 'students.view', false, all)).toEqual(['school.settings']);
  const staff = ['staff.view', 'staff.edit', 'staff.status', 'staff.teaching'];
  expect(toggleAccess([], 'staff.status', true, staff)).toEqual(['staff.view', 'staff.edit', 'staff.status']);
  expect(toggleAccess([], 'staff.teaching', true, staff)).toEqual(['staff.view', 'staff.edit', 'staff.teaching']);
});
