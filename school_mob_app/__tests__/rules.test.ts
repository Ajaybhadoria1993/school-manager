import { resolveEnv } from '@/core/config/env';
import type { AuthUser } from '@/core/session/types';
import { clock12, todayInIndia } from '@/core/utils/dates';
import { appKindOf, appRefusal } from '@/core/utils/permissions';
import { periodLines, type PeriodsDay } from '@/features/home/model';
import { menuFor } from '@/features/more/menu';
import { tabsFor } from '@/navigation/tabs';

const user = (over: Partial<AuthUser>): AuthUser => ({
  id: '1',
  name: 'Test Person',
  email: 't@example.com',
  username: null,
  role: 'teacher',
  tenantId: 's1',
  ...over,
});

const titles = (u: AuthUser) =>
  menuFor(u).flatMap(g => g.entries.map(e => e.title));
const tabKeys = (u: AuthUser) => tabsFor(appKindOf(u), u).map(t => t.key);

describe('who gets what', () => {
  it('names the teacher’s own periods apart from the class’s time table', () => {
    const teacher = user({ permissions: ['timetable.view'] });
    const labels = tabsFor(appKindOf(teacher), teacher).map(t => t.label);
    expect(labels).toContain('My periods');
    expect(labels).not.toContain('Time table');
  });

  it('gives a teacher the teacher app, without school-wide pages', () => {
    const teacher = user({ permissions: ['timetable.view', 'students.view'] });
    expect(appKindOf(teacher)).toBe('teacher');
    expect(tabKeys(teacher)).toEqual([
      'home',
      'myclass',
      'timetable',
      'chat',
      'more',
    ]);
    // A teacher's own list never opens the whole school's pages.
    expect(titles(teacher)).not.toContain('Students');
    expect(titles(teacher)).toContain('My leave');
    expect(titles(teacher)).not.toContain('Class attendance');
    expect(titles(user({ holdsClass: true }))).toContain('Class attendance');
  });

  it('puts a teacher’s Class tests beside Result, and the school’s under Exam', () => {
    const group = (u: AuthUser, name: string) =>
      (menuFor(u).find(g => g.group === name)?.entries ?? []).map(e => e.title);
    const teaching = group(
      user({ permissions: ['exams.view', 'classwork.view'] }),
      'Teaching',
    );
    expect(teaching.indexOf('Class tests')).toBe(
      teaching.indexOf('Result') + 1,
    );
    const head = user({ role: 'school_admin' });
    const academics = group(head, 'Academics');
    expect(academics.indexOf('School class tests')).toBe(
      academics.indexOf('Exam') + 1,
    );
    expect(titles(head)).not.toContain('Class tests');
  });

  it('gives the head every school page', () => {
    const head = user({ role: 'school_admin' });
    expect(appKindOf(head)).toBe('admin');
    expect(tabKeys(head)).toEqual([
      'home',
      'students',
      'attendance',
      'chat',
      'more',
    ]);
    expect(titles(head)).toEqual(
      expect.arrayContaining(['Students', 'Student fees', 'Permissions']),
    );
    expect(titles(head)).not.toContain('My leave');
  });

  it('gives staff only what the school ticked', () => {
    const desk = user({ role: 'receptionist', permissions: ['calendar.view'] });
    expect(appKindOf(desk)).toBe('staff');
    expect(titles(desk)).not.toContain('Students');
    expect(
      titles(user({ role: 'receptionist', permissions: ['students.view'] })),
    ).toContain('Students');
    expect(
      appKindOf(user({ role: 'accountant', permissions: ['dashboard.view'] })),
    ).toBe('admin');
  });

  it('keeps parents, the platform team and unapproved schools out', () => {
    expect(appRefusal(user({ role: 'parent' }), 'approved')).toBeTruthy();
    expect(appRefusal(user({ role: 'super_admin' }), undefined)).toBeTruthy();
    expect(
      appRefusal(user({ role: 'school_admin' }), 'onboarding'),
    ).toBeTruthy();
    expect(appRefusal(user({}), 'approved')).toBeNull();
  });
});

describe('where the app connects', () => {
  it('uses this computer by default, without a trailing slash', () => {
    expect(resolveEnv({}).origin).toBe('http://10.0.2.2:5000');
    expect(
      resolveEnv({ LOCAL_ORIGIN: 'http://192.168.1.5:5000/' }).origin,
    ).toBe('http://192.168.1.5:5000');
  });

  it('refuses plain http outside local', () => {
    expect(() =>
      resolveEnv({ APP_ENV: 'production', SERVER_ORIGIN: 'http://x.in' }),
    ).toThrow();
    expect(
      resolveEnv({ APP_ENV: 'production', SERVER_ORIGIN: 'https://x.in' })
        .origin,
    ).toBe('https://x.in');
  });
});

describe('times', () => {
  it('reads the day in India and shows 12-hour times', () => {
    // 20:00 UTC is already the next day in India.
    expect(todayInIndia(new Date('2026-12-05T20:00:00Z'))).toBe('2026-12-06');
    expect(clock12('00:05')).toBe('12:05 AM');
    expect(clock12('14:20')).toBe('2:20 PM');
  });

  it('marks the period going on and leaves breaks out', () => {
    const lesson = {
      classId: 'c',
      sectionId: null,
      label: 'Class 5',
      subjectName: 'Maths',
    };
    const day: PeriodsDay = {
      date: '2026-12-05',
      holiday: null,
      off: false,
      rows: [
        {
          kind: 'period',
          label: '',
          start: '08:00',
          end: '08:40',
          period: 1,
          lessons: [lesson],
        },
        {
          kind: 'break',
          label: 'Lunch',
          start: '08:40',
          end: '09:00',
          period: null,
          lessons: [],
        },
        {
          kind: 'period',
          label: '',
          start: '09:00',
          end: '09:40',
          period: 2,
          lessons: [],
        },
      ],
    };
    const lines = periodLines(day, 9 * 60 + 10);
    expect(lines.map(l => [l.badge, l.title, l.pill?.text ?? null])).toEqual([
      ['P1', 'Class 5 · Maths', 'Done'],
      ['P2', 'Free period', 'Now'],
    ]);
    expect(periodLines(day, null).some(l => l.now)).toBe(false);
  });
});
