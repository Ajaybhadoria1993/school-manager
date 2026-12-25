/** A person's attendance for the whole session: student, teacher and staff on one screen, Yearly and Monthly. */
import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { teachers, staff } from '@/features/pages/defs/people';
import { AttendanceSummaryScreen } from '@/features/attendance/ui/AttendanceSummaryScreen';
import { monthWords, percentWords, yearOf } from '@/features/attendance/model';

const student = {
  student: { id: 's1', name: 'Aadhya Sharma' },
  year: '2026-27',
  from: '2026-04-01',
  to: '2027-03-31',
  today: '2026-12-23',
  joined: null,
  workingDays: { total: 297, sofar: 219 },
  present: 207,
  absent: 10,
  leave: 2,
  notTaken: 0,
  beforeJoining: 0,
  percent: 95,
  months: [
    { month: '2026-11', total: 26, gone: 26, present: 24, absent: 1, leave: 1, notTaken: 0, beforeJoining: 0, percent: 92 },
    { month: '2026-12', total: 25, gone: 20, present: 18, absent: 2, leave: 0, notTaken: 0, beforeJoining: 0, percent: 90 },
  ],
};
const teacher = {
  person: { id: 't1', name: 'Asha Verma' },
  year: '2026-27',
  workingDays: { total: 297, sofar: 219 },
  paidLeave: { allowed: 8, used: 2.5, unpaid: 0, left: 5.5, usedFromHalfDays: 0.5, perMonth: 1, halfDays: 3, halfDayCut: 0.5, halfDayUsesLeave: true },
  present: 208,
  absent: 9,
  leave: 2,
  notCounted: 3,
  beforeJoining: 0,
  noLogin: 3,
  off: 0,
  percent: 96,
  months: [{ month: '2026-12', total: 25, gone: 20, present: 19, absent: 1, leave: 2, notCounted: 0, percent: 95, paidLeave: 2.5, unpaidLeave: 0, paidFromHalfDays: 0.5, paidLeftInMonth: 0 }],
};

const asked: string[] = [];
let tree: ReactTestRenderer.ReactTestRenderer;
const settle = async () => {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    });
  }
};
const words = () =>
  tree.root
    .findAllByType(Text)
    .map(node => [node.props.children].flat().join(''))
    .join('\n');

async function open(kind: 'student' | 'teacher' | 'staff' | 'me', id: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => {
    tree = ReactTestRenderer.create(
      <QueryClientProvider client={client}>
        <AttendanceSummaryScreen kind={kind} id={id} name="X" onBack={jest.fn()} />
      </QueryClientProvider>,
    );
  });
  await settle();
}

beforeEach(() => {
  asked.length = 0;
  authedApi.defaults.adapter = async config => {
    const url = String(config.url);
    asked.push(url);
    const data = url.includes('/students/') ? student : teacher;
    return { status: 200, statusText: '', headers: {}, config, data: { success: true, data } };
  };
});
afterEach(async () => {
  await act(async () => tree?.unmount());
});

describe('Attendance for the session', () => {
  it('shows a student the session figures, with leave apart and the months', async () => {
    await open('student', 's1');
    expect(asked).toEqual(['/attendance/students/s1/summary']);
    const text = words();
    expect(text).toContain('297');
    expect(text).toContain('219');
    expect(text).toContain('207');
    expect(text).toContain('Leave');
    expect(text).toContain('95%');
    expect(text).toContain('November 2026');
    expect(text).toContain('December 2026');
  });

  it('Monthly shows the last month, and another month when it is picked', async () => {
    await open('student', 's1');
    const tab = (index: number) =>
      tree.root.findAll(n => n.props.accessibilityRole === 'tab' && typeof n.props.onPress === 'function')[index];
    await act(async () => tab(1).props.onPress());
    expect(words()).toContain('December 2026');
    expect(words()).toContain('90%');
    expect(words()).not.toContain('Leave');
    const nov = tree.root.findAll(n => n.props.accessibilityLabel === 'November 2026' && typeof n.props.onPress === 'function')[0];
    await act(async () => nov.props.onPress());
    expect(words()).toContain('92%');
    expect(words()).toContain('Leave');
  });

  it('opens a teacher and says the days that are not counted', async () => {
    await open('teacher', 't1');
    expect(asked).toEqual(['/attendance/teachers/t1/summary']);
    expect(words()).toContain('208');
    expect(words()).toContain('3 days not counted');
  });

  it('says a teacher the paid leave: allowed, taken, not paid and left; and the month\'s own', async () => {
    await open('teacher', 't1');
    let text = words();
    expect(text).toContain('Paid leave');
    expect(text).toContain('Allowed in the session');
    // The days taken are said in two: those the leave days took and those the half days took.
    expect(text).toContain('Paid by leave days');
    expect(text).toContain('Paid by half days');
    expect(text).toContain('Paid leave left');
    // What the school's rule says that the figures do not.
    expect(text).toContain('Paid leave is at most 1 day a month.');
    expect(text).toContain('3 half days take half a day of paid leave each.');
    expect(text).toContain("A half day not covered by paid leave costs half a day's pay.");
    const tab = tree.root.findAll(n => n.props.accessibilityRole === 'tab' && typeof n.props.onPress === 'function')[1];
    await act(async () => tab.props.onPress());
    text = words();
    expect(text).toContain('Paid by half days');
    expect(text).toContain('Not paid this month');
    // What the month could still pay, next to what the session has.
    expect(text).toContain('Paid leave left this month');
    expect(text).toContain('Paid leave left in the session');
  });

  it('says nothing of paid leave while the school has no rule', async () => {
    await open('student', 's1');
    expect(words()).not.toContain('Paid leave');
  });

  it('reads my own session from the address of my own', async () => {
    await open('me', '');
    expect(asked).toEqual(['/attendance/me/summary']);
    expect(words()).toContain('Paid leave left');
  });

  it('reads the staff session from the staff address', async () => {
    await open('staff', 'f1');
    expect(asked).toEqual(['/attendance/staff/f1/summary']);
  });

  it('writes months and percents plainly', () => {
    expect(monthWords('2026-04')).toBe('April 2026');
    expect(percentWords(null)).toBe('–');
    expect(yearOf(teacher as never).name).toBe('Asha Verma');
  });
});

type Rows = { sections: { rows: { attendance?: unknown }[] }[] };

describe('The Attendance button of a teacher and a staff row', () => {
  it('is on both rows, for the permission that reads their attendance', async () => {
    authedApi.defaults.adapter = async config => {
      const url = String(config.url);
      const data = url.startsWith('/staff/teachers')
        ? { items: [{ id: 't1', name: 'Asha Verma', isActive: true }] }
        : { items: [{ id: 'f1', name: 'Anuj Singh', isActive: true }], counts: {} };
      return { status: 200, statusText: '', headers: {}, config, data: { success: true, data } };
    };
    const t = await teachers.load({ tab: 'active' } as never);
    expect((t as Rows).sections[0].rows[0].attendance).toMatchObject({
      kind: 'teacher',
      id: 't1',
      needs: ['attendance.teachers'],
    });
    const s = await staff.load({ tab: 'active' } as never);
    expect((s as Rows).sections[0].rows[0].attendance).toMatchObject({
      kind: 'staff',
      id: 'f1',
      needs: ['attendance.staff'],
    });
  });
});
