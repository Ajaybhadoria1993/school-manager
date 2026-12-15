/**
 * Same rules as the website (FrontEnd-React/src/utils/permissions.ts). This only
 * decides what is shown: the server checks every request again.
 */
import type { AuthUser, UserRole } from '@/core/session/types';

export const FULL_ACCESS_ROLES: readonly UserRole[] = [
  'school_admin',
  'principal',
];

/** For a session that carries no list of its own. */
const USUAL: Partial<Record<UserRole, readonly string[]>> = {
  teacher: [
    'calendar.view',
    'attendance.view',
    'attendance.mark',
    'leaves.view',
    'leaves.decide',
    'classwork.view',
    'classwork.manage',
    'exams.view',
    'exams.marks',
    'timetable.view',
  ],
  accountant: [
    'dashboard.view',
    'students.view',
    'calendar.view',
    'fees.view',
    'fees.collect',
    'fees.manage',
    'accounts.reports',
    'expenses.view',
    'expenses.manage',
    'payroll.view',
    'payroll.manage',
    'events.view',
    'events.collect',
    'events.manage',
  ],
  // Her desk (backend permissions/constants.ts DEFAULT_PERMISSIONS.receptionist, 2026-12-06).
  receptionist: [
    'students.view',
    'students.add',
    'teachers.view',
    'teachers.add',
    'staff.view',
    'staff.add',
    'inquiries.view',
    'inquiries.manage',
    'attendance.view',
    'attendance.teachers',
    'attendance.staff',
    'transport.view',
    'fees.view',
    'fees.collect',
    'events.view',
    'events.collect',
    'documents.view',
    'letters.view',
    'letters.manage',
    'timetable.edit',
    'calendar.view',
    // The History screen (2026-12-08): the desk sees who changed what too.
    'history.view',
  ],
  // The director sees a student's fees, only to look (2026-12-07).
  management: ['calendar.view', 'fees.view'],
  staff: ['calendar.view'],
};

/** The school's subscription: its administrator, and whoever of the people who run the school was given it (full access alone is not it). */
export const maySubscribe = (user: AuthUser): boolean =>
  user.role === 'school_admin' ||
  !!user.permissions?.includes('subscription.manage');

export function can(user: AuthUser, ...keys: string[]): boolean {
  if (FULL_ACCESS_ROLES.includes(user.role)) {
    return true;
  }
  const list = user.permissions ?? USUAL[user.role] ?? [];
  return keys.some(key => list.includes(key));
}

/** A login that works on its own classes or children, not on the school. */
const OWN_ONLY_ROLES: readonly UserRole[] = ['teacher', 'parent', 'student'];

export function canOnSchool(user: AuthUser, ...keys: string[]): boolean {
  if (!OWN_ONLY_ROLES.includes(user.role)) {
    return can(user, ...keys);
  }
  return keys.some(key => (user.schoolPermissions ?? []).includes(key));
}

/** The three shapes of the app. */
export type AppKind = 'admin' | 'teacher' | 'staff';

/** Which home and bottom bar a person gets (the website's pages/dashboard rule). */
export function appKindOf(user: AuthUser): AppKind {
  if (user.role === 'teacher') {
    return canOnSchool(user, 'dashboard.view') ? 'admin' : 'teacher';
  }
  if (!FULL_ACCESS_ROLES.includes(user.role) && !can(user, 'dashboard.view')) {
    return 'staff';
  }
  return 'admin';
}

/** Why this sign-in cannot use the app, or null when it can. */
export function appRefusal(
  user: AuthUser,
  approvalStatus: string | undefined,
): string | null {
  if (user.role === 'super_admin') {
    return 'Super admin works on the website. Please sign in there.';
  }
  if (user.role === 'parent' || user.role === 'student') {
    return 'This app is for school staff. Parents get their own app later.';
  }
  if (approvalStatus && approvalStatus !== 'approved') {
    return 'Your school is not approved yet. Finish setting it up on the website.';
  }
  return null;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  school_admin: 'School Admin',
  principal: 'Principal',
  accountant: 'Accountant',
  teacher: 'Teacher',
  receptionist: 'Receptionist',
  management: 'Management',
  staff: 'Staff',
  parent: 'Parent',
  student: 'Student',
};

/** A staff member whose post is Driver: their app is the trip and little else (2026-12-15, the website's isDriver). */
export const isDriver = (user: AuthUser): boolean =>
  user.role === 'staff' && user.roleLabel === 'Driver';

export const roleName = (user: AuthUser) =>
  user.roleLabel ?? ROLE_LABELS[user.role];
