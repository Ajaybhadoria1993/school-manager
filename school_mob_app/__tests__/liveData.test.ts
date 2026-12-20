import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import { staleForAreas } from '@/core/realtime/liveData';
import { useSession } from '@/core/session/sessionStore';
import { authApi } from '@/features/auth/api';

/** A screen nobody has to pull down: every query of the app is reached by some module's signal. */

const src = join(__dirname, '../src');
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap(name => {
    const at = join(dir, name);
    return statSync(at).isDirectory() ? files(at) : /\.tsx?$/.test(name) ? [at] : [];
  });

/** The bell has its own push on the same line. */
const PUSHED = ['notifications'];
const AREAS = ['academics', 'students', 'student-pickup', 'subjects', 'staff', 'timetable', 'parent', 'classroom', 'exams', 'attendance', 'transport', 'documents', 'letters', 'inquiries', 'requests', 'role-change', 'fees', 'expenses', 'payroll', 'school-events', 'accounts', 'permissions', 'plans', 'subscription', 'profile', 'whatsapp', 'tenants', 'onboarding', 'chat'];

test('every query is read again when its module changes', () => {
  const keys = new Set<string>();
  for (const file of files(src)) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/queryKey:\s*\[\s*'([\w-]+)'/g)) keys.add(match[1]);
    if (file.endsWith('keys.ts')) for (const match of text.matchAll(/\[\s*'([\w-]+)'/g)) keys.add(match[1]);
  }
  expect(keys.size).toBeGreaterThan(15);
  const reached = new Set(staleForAreas(AREAS));
  expect([...keys].filter(key => !PUSHED.includes(key) && !reached.has(key))).toEqual([]);
});

test('every module of the API has its reads named', () => {
  expect(AREAS.filter(area => staleForAreas([area]).filter(key => key !== 'history').length === 0)).toEqual([]);
});

test('a role change asked or answered reaches the staff screens', () => {
  expect(staleForAreas(['role-change'])).toContain('staff');
  expect(staleForAreas(['tenants'])).toContain('staff');
});

test('who is signed in is read again: a ticked box or a new role reaches the app without signing in again', async () => {
  const user = { id: 'u1', name: 'Asha', role: 'receptionist', permissions: ['calendar.view'] };
  const tenant = { id: 't1', name: 'Sunrise', approvalStatus: 'approved', disabledFeatures: [] };
  useSession.setState({ status: 'signedIn', user: user as never, tenant: tenant as never });
  const me = jest.spyOn(authApi, 'me').mockResolvedValue({
    user: { ...user, permissions: ['calendar.view', 'students.view'] },
    tenant: { ...tenant, name: 'Sunrise Senior' },
  } as never);
  await useSession.getState().readAgain();
  expect(useSession.getState().user?.permissions).toEqual(['calendar.view', 'students.view']);
  expect(useSession.getState().tenant?.name).toBe('Sunrise Senior');
  me.mockRestore();
});
