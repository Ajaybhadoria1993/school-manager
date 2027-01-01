/** Arrangements on the phone (2026-12-12): the desk puts in teachers. Leave is a page of its own since 2026-12-30. */
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { askSubstitutes, canArrange, type ArrangementDay } from '@/features/attendance/arrangeAsks';
import { askLeaveAnswer } from '@/features/leave/school';
import { arrangements, leave } from '@/features/pages/defs/attendance';

const free = (id: string, name: string) => ({ id, name, today: 2, in: true, full: false });
const DAY: ArrangementDay = {
  date: '2026-12-14',
  editable: true,
  holiday: null,
  away: [
    {
      teacher: { id: 't1', name: 'Meena Singh' },
      status: 'absent',
      lessons: [
        { classId: 'c5', sectionId: null, label: 'Class 5', period: 1, start: '08:30', subjectName: 'Maths', substitute: null, free: [free('t2', 'Dev Patel'), free('t3', 'Asha Rao')] },
        { classId: 'c6', sectionId: null, label: 'Class 6', period: 3, start: '10:00', subjectName: 'Maths', substitute: { id: 't4', name: 'Ravi Kumar' }, free: [] },
        { classId: 'c7', sectionId: null, label: 'Class 7', period: 4, start: '11:00', subjectName: 'Maths', substitute: null, free: [] },
      ],
      attendance: [{ classId: 'c5', sectionId: null, label: 'Class 5', cover: null, options: [{ id: 't2', name: 'Dev Patel', period: 1 }] }],
    },
  ],
};

const asked: { method: string; url: string; body: unknown }[] = [];
beforeEach(() => {
  asked.length = 0;
  authedApi.defaults.adapter = async config => {
    const url = String(config.url);
    asked.push({ method: String(config.method), url, body: config.data ? JSON.parse(String(config.data)) : undefined });
    return { status: 200, statusText: '', headers: {}, config, data: { success: true, data: DAY } };
  };
});
const signIn = (permissions: string[], role: AuthUser['role'] = 'receptionist') =>
  useSession.setState({ user: { id: 'me', name: 'Priya', role, tenantId: 's1', permissions } as AuthUser });
const load = () => arrangements.load({ tab: '', date: DAY.date, from: '', to: '', picked: {}, choice: null, page: 1 });

describe('who sees what', () => {
  it('the receptionist has the arrangements, with no leave list on them', async () => {
    signIn(['timetable.edit']);
    expect(arrangements.tabs).toBeUndefined();
    const v = await load();
    expect(asked.map(a => a.url)).toEqual(['/timetable/arrangements']);
    expect(v.sections.map(s => s.title)).toEqual(['Teachers away this day']);
    expect(v.stats?.[1]).toMatchObject({ value: '1 / 3', label: 'Periods arranged' });
    expect(v.sections[0].rows[0].actions?.[0]).toMatchObject({ label: 'Put in teachers', needs: ['timetable.edit'] });
  });

  it('whoever only answers leave has the teachers’ and the staff’s; the school admin the students’ too', () => {
    signIn(['staffleaves.view']);
    expect(leave.tabs?.map(t => t.label)).toEqual(['Teachers', 'Staff']);
    signIn([], 'school_admin');
    expect(leave.tabs?.map(t => t.label)).toEqual(['Students', 'Teachers', 'Staff']);
  });
});

describe('putting in teachers', () => {
  const spec = () => askSubstitutes(DAY, DAY.away[0]);

  it('asks for every period with someone free, keeps the one put in, and says where nobody is free', () => {
    const s = spec();
    const fields = s.fields!({ text: s.start!, lines: [] });
    expect(fields.map(f => f.key)).toEqual(['lesson.0', 'lesson.1', 'cover.0']);
    expect(fields[1]).toMatchObject({ options: [{ id: 't4', label: 'Ravi Kumar' }] });
    expect(s.note).toContain('Class 7, Period 4');
  });

  it('sends only what changed: one put in, one taken off, the attendance given', async () => {
    const s = spec();
    await s.send({ text: { ...s.start, 'lesson.0': 't2', 'lesson.1': '', 'cover.0': 't2' }, lines: [] });
    expect(asked).toEqual([
      { method: 'put', url: '/timetable/arrangements', body: { date: DAY.date, classId: 'c5', sectionId: null, period: 1, absentTeacherId: 't1', substituteTeacherId: 't2' } },
      { method: 'put', url: '/timetable/arrangements', body: { date: DAY.date, classId: 'c6', sectionId: null, period: 3, absentTeacherId: 't1', substituteTeacherId: null } },
      { method: 'put', url: '/timetable/arrangements/attendance', body: { date: DAY.date, classId: 'c5', sectionId: null, absentTeacherId: 't1', coverTeacherId: 't2' } },
    ]);
  });

  it('a day that is over, or a teacher who has come, is only read', () => {
    expect(canArrange(DAY, DAY.away[0])).toBe(true);
    expect(canArrange({ ...DAY, editable: false }, DAY.away[0])).toBe(false);
    expect(canArrange(DAY, { ...DAY.away[0], status: 'arrived' })).toBe(false);
  });
});

it('a leave is approved or declined with a reason, or with none', async () => {
  const url = '/attendance/leaves/v1/decide';
  const asks = { name: 'Meena', fromDate: '2026-12-14', toDate: '2026-12-14', days: 1, reason: 'Fever' };
  await askLeaveAnswer(asks, 'approved', url).send({ text: { note: ' Get well ' }, lines: [] });
  await askLeaveAnswer(asks, 'declined', url).send({ text: { note: '' }, lines: [] });
  expect(asked).toEqual([
    { method: 'post', url, body: { status: 'approved', note: 'Get well' } },
    { method: 'post', url, body: { status: 'declined', note: null } },
  ]);
});
