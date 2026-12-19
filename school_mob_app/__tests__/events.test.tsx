/**
 * Events and functions on the phone (2026-12-07, owner: "Event & Function ka tab banao... ise school fees se alag rakhna"; docs/events.md), and the
 * school's and the front desk's homes made like the website's (the days chosen, the money, the attention lines, the absent children's parents).
 */
import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { todayInIndia } from '@/core/utils/dates';
import { checkEvent, checkPay, formOf, pickChildren, type EventStudent, type SchoolEvent } from '@/features/events/model';
import { EventFormScreen } from '@/features/events/ui/EventFormScreen';
import { EventPayScreen } from '@/features/events/ui/EventPayScreen';
import { EventScreen } from '@/features/events/ui/EventScreen';
import { EventsScreen } from '@/features/events/ui/EventsScreen';
import { AdminHome } from '@/features/home/ui/AdminHome';
import { ReceptionHome } from '@/features/home/ui/ReceptionHome';
import { menuFor } from '@/features/more/menu';
import { DateField } from '@/shared/ui/forms';

const mockNavigate = jest.fn();
jest.mock('@/navigation/routes', () => ({
  useRootNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
  openPage: (nav: { navigate: (n: string, p?: unknown) => void }, title: string) => nav.navigate('Page', { title }),
}));

const today = todayInIndia();
const FIGURES = { students: 3, joining: 3, notJoining: 0, notAsked: 0, paid: 1, part: 0, due: 2, expected: 1500, collected: 500, left: 1000 };
const ANNUAL: SchoolEvent = {
  id: 'e1',
  title: 'Annual Function',
  startDate: '2026-12-20',
  endDate: '2026-12-20',
  everyone: true,
  classIds: [],
  classNames: [],
  note: 'Come in white dress',
  charge: { amount: 500, dueDate: null },
  participation: 'compulsory',
  status: 'upcoming',
  createdBy: 'Asha',
  figures: FIGURES,
};
const PICNIC: SchoolEvent = {
  ...ANNUAL,
  id: 'e2',
  title: 'Picnic',
  everyone: false,
  classIds: ['c1'],
  classNames: ['Class 1'],
  participation: 'optional',
  figures: { ...FIGURES, joining: 1, notAsked: 2, paid: 0, due: 1, expected: 500, collected: 0, left: 500 },
};
const child = (over: Partial<EventStudent>): EventStudent => ({
  studentId: 's1',
  name: 'Asha Verma',
  admissionNumber: 'A1',
  classId: 'c1',
  classLabel: 'Class 1',
  left: false,
  guardian: { name: 'Ravi Verma', mobile: '9876543210' },
  choice: null,
  paid: 0,
  due: 500,
  status: 'due',
  ...over,
});
const RECEIPT = { id: 'r1', number: 'EV/2026-2027/0001', eventId: 'e1', eventTitle: 'Annual Function', studentId: 's1', studentName: 'Asha Verma', paidOn: today, amount: 500, mode: 'cash', reference: null, note: null, receivedBy: 'Asha', status: 'valid', cancelled: null };

const answers: Record<string, unknown> = {};
const asked: { method: string; url: string; params: Record<string, unknown>; body: unknown }[] = [];

function serve() {
  authedApi.defaults.adapter = async config => {
    const url = String(config.url);
    const method = String(config.method ?? 'get').toLowerCase();
    asked.push({ method, url, params: (config.params ?? {}) as Record<string, unknown>, body: config.data ? JSON.parse(String(config.data)) : undefined });
    const data = answers[`${method.toUpperCase()} ${url}`] ?? answers[url] ?? { items: [] };
    return { status: 200, statusText: '', headers: {}, config, data: { success: true, data } };
  };
}

let client: QueryClient;
let tree: ReactTestRenderer.ReactTestRenderer;
const settle = async () => {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    });
  }
};
const words = () => tree.root.findAllByType(Text).map(n => [n.props.children].flat().join('')).join('\n');
const press = async (label: string) => {
  const node = tree.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function').at(-1);
  expect(node).toBeDefined();
  await act(async () => node?.props.onPress());
  await settle();
};
const has = (label: string) => tree.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function').length > 0;
const type = async (label: string, text: string) => {
  const box = tree.root.findAll(n => n.props.label === label && typeof n.props.onChangeText === 'function').at(0);
  expect(box).toBeDefined();
  await act(async () => box?.props.onChangeText(text));
};
const writes = () => asked.filter(a => a.method !== 'get');

async function show(node: React.ReactElement) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => {
    tree = ReactTestRenderer.create(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
  });
  await settle();
}

const signIn = (role: AuthUser['role'] = 'school_admin', permissions?: string[]) =>
  useSession.setState({
    user: { id: 'me', name: 'Anuj', role, tenantId: 's1', ...(permissions ? { permissions, schoolPermissions: permissions } : {}) } as AuthUser,
    tenant: { id: 's1', name: 'Sunrise School', isActive: true, approvalStatus: 'approved' },
  });

beforeEach(() => {
  asked.length = 0;
  for (const k of Object.keys(answers)) delete answers[k];
  mockNavigate.mockClear();
  serve();
  signIn();
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

describe('the rules the screens share', () => {
  it('filters the children by chip, class and search', () => {
    const rows = [
      child({}),
      child({ studentId: 's2', name: 'Kabir Rao', admissionNumber: 'A2', paid: 500, due: 0, status: 'paid', choice: 'yes' }),
      child({ studentId: 's3', name: 'Meera Das', classId: 'c2', classLabel: 'Class 2', status: 'not_joining', choice: 'no', due: 0 }),
    ];
    expect(pickChildren(rows, 'due', null, '').map(r => r.name)).toEqual(['Asha Verma']);
    expect(pickChildren(rows, 'paid', null, '').map(r => r.name)).toEqual(['Kabir Rao']);
    expect(pickChildren(rows, 'not_joining', null, '').map(r => r.name)).toEqual(['Meera Das']);
    expect(pickChildren(rows, 'all', 'c2', '').map(r => r.name)).toEqual(['Meera Das']);
    expect(pickChildren(rows, 'all', null, 'a2').map(r => r.name)).toEqual(['Kabir Rao']);
  });

  it("checks an event and a payment with the website's words", () => {
    expect(checkEvent(formOf(null))).toMatchObject({ title: 'Write the name of the event', startDate: 'Choose the day' });
    expect(checkEvent({ ...formOf(ANNUAL), endDate: '2026-12-19' }).endDate).toBe('The last day cannot be before the first');
    expect(checkEvent({ ...formOf(ANNUAL), scope: 'some', classIds: [] }).classIds).toBe('Choose the classes');
    expect(checkEvent({ ...formOf(ANNUAL), dueDate: '2026-12-25' })['charge.dueDate']).toBe('The pay-by day cannot be after the event');
    expect(checkPay({ amount: '600', mode: 'cash', reference: '', paidOn: today }, 500, today).amount).toBe('Only ₹500 is still to pay');
    expect(checkPay({ amount: '500', mode: 'cheque', reference: '', paidOn: today }, 500, today).reference).toBe('Write the cheque or transaction number');
    expect(checkPay({ amount: '500', mode: 'cash', reference: '', paidOn: today }, 500, today)).toEqual({});
  });

  it('the menu has Events & functions for whoever may see, take money or manage them', () => {
    const titles = (u: Partial<AuthUser>) => menuFor({ id: 'me', name: 'A', tenantId: 's1', ...u } as AuthUser).flatMap(g => g.entries.map(e => e.title));
    expect(titles({ role: 'school_admin' })).toContain('Events & functions');
    expect(titles({ role: 'accountant' })).toContain('Events & functions'); // the usual list until the school saves one
    expect(titles({ role: 'receptionist', permissions: ['events.collect'] })).toContain('Events & functions');
    expect(titles({ role: 'receptionist', permissions: ['fees.view'] })).not.toContain('Events & functions');
  });
});

describe('the list of events', () => {
  it('shows each event with its days, for whom, its money and what came in; Add event for the school', async () => {
    answers['/school-events'] = { year: { id: 'y', name: '2026-2027', status: 'active' }, items: [ANNUAL, PICNIC] };
    const onOpen = jest.fn();
    const onAdd = jest.fn();
    await show(<EventsScreen onBack={jest.fn()} onOpen={onOpen} onAdd={onAdd} />);
    const text = words();
    expect(text).toContain('Whole school');
    expect(text).toContain('₹500 a child · Every child');
    expect(text).toContain('Paid 1 of 3');
    expect(text).toContain('Those who say yes');
    expect(text).toContain('2 not asked');
    expect(text).toContain('₹1,500');
    await press('Annual Function');
    expect(onOpen).toHaveBeenCalledWith('e1');
    await press('Add event');
    expect(onAdd).toHaveBeenCalled();
  });

  it('the desk (look and take money) gets no Add event, nor in a closed year', async () => {
    signIn('receptionist', ['events.view', 'events.collect']);
    answers['/school-events'] = { year: null, items: [ANNUAL] };
    await show(<EventsScreen onBack={jest.fn()} onOpen={jest.fn()} onAdd={jest.fn()} />);
    expect(has('Annual Function')).toBe(true);
    expect(has('Add event')).toBe(false);
  });
});

describe('one event', () => {
  it('lists its children with what they paid; Take money opens with what is due', async () => {
    signIn('receptionist', ['events.view', 'events.collect']);
    answers['/school-events/e1'] = ANNUAL;
    answers['/school-events/e1/students'] = { items: [child({}), child({ studentId: 's2', name: 'Kabir Rao', paid: 500, due: 0, status: 'paid' })], count: 2 };
    const onTake = jest.fn();
    await show(<EventScreen id="e1" onBack={jest.fn()} onChange={jest.fn()} onTake={onTake} />);
    expect(words()).toContain('Kabir Rao');
    expect(words()).toContain('Paid ₹500');
    expect(has('Take money from Kabir Rao')).toBe(false);
    expect(has('Change')).toBe(false); // only for events.manage
    await press('Take money from Asha Verma');
    expect(onTake).toHaveBeenCalledWith({ eventId: 'e1', title: 'Annual Function', studentId: 's1', name: 'Asha Verma', owed: 500, mobile: '9876543210' });
    expect(asked.filter(a => a.url === '/school-events/e1/students')).toHaveLength(1);
  });

  it('an optional event: No says the child is not joining', async () => {
    answers['/school-events/e2'] = PICNIC;
    answers['/school-events/e2/students'] = { items: [child({ status: 'not_asked', due: 0 })], count: 1 };
    answers['POST /school-events/e2/students/s1/choice'] = child({ choice: 'no', status: 'not_joining', due: 0 });
    await show(<EventScreen id="e2" onBack={jest.fn()} onChange={jest.fn()} onTake={jest.fn()} />);
    expect(words()).toContain('Not asked');
    expect(words()).toContain('₹500 to pay'); // a child not asked owes the whole amount if they pay
    await press('Asha Verma is not joining');
    expect(writes()).toEqual([expect.objectContaining({ url: '/school-events/e2/students/s1/choice', body: { joining: false } })]);
  });

  it('the receipts tab lists the money taken', async () => {
    answers['/school-events/e1'] = ANNUAL;
    answers['/school-events/e1/receipts'] = { items: [RECEIPT] };
    await show(<EventScreen id="e1" onBack={jest.fn()} onChange={jest.fn()} onTake={jest.fn()} />);
    await press('Receipts');
    expect(words()).toContain('EV/2026-2027/0001 · ₹500');
    answers['POST /accounts/papers/event-receipt/r1/share'] = { url: 'https://school.example/api/v1/shared/tok', expiresAt: '2027-01-06', fileName: 'Event.pdf', told: 0 };
    await press('Download EV/2026-2027/0001');
    expect(writes()).toEqual([expect.objectContaining({ url: '/accounts/papers/event-receipt/r1/share' })]);
  });
});

describe('taking the money', () => {
  it('refuses more than is due, then saves and offers the receipt', async () => {
    answers['POST /school-events/e1/students/s1/payments'] = RECEIPT;
    await show(<EventPayScreen eventId="e1" title="Annual Function" studentId="s1" name="Asha Verma" owed={500} mobile="9876543210" onBack={jest.fn()} />);
    await type('Amount (₹) *', '600');
    await press('Take ₹600');
    expect(words()).toContain('Only ₹500 is still to pay');
    expect(writes()).toHaveLength(0);
    await type('Amount (₹) *', '500');
    await press('Take ₹500');
    expect(writes()).toEqual([expect.objectContaining({ url: '/school-events/e1/students/s1/payments', body: { amount: 500, mode: 'cash', paidOn: today } })]);
    expect(words()).toContain('₹500 taken from Asha Verma');
    expect(has('Download')).toBe(true);
    expect(has('WhatsApp')).toBe(true);
  });
});

describe('adding an event', () => {
  it('asks for the name and the day, then sends the event', async () => {
    const onSaved = jest.fn();
    answers['POST /school-events'] = ANNUAL;
    await show(<EventFormScreen onBack={jest.fn()} onSaved={onSaved} />);
    await press('Save event');
    expect(words()).toContain('Write the name of the event');
    expect(writes()).toHaveLength(0);
    await type('Name of the event *', 'Annual Function');
    const day = tree.root.findAllByType(DateField).find(n => n.props.label === 'Day *');
    await act(async () => day?.props.onChange('2026-12-20'));
    await type('Money a child (₹)', '500');
    await press('Those who say yes');
    await press('Save event');
    expect(writes()).toEqual([
      expect.objectContaining({
        method: 'post',
        url: '/school-events',
        body: { title: 'Annual Function', startDate: '2026-12-20', endDate: null, classIds: [], note: null, charge: { amount: 500, dueDate: null }, participation: 'optional' },
      }),
    ]);
    expect(onSaved).toHaveBeenCalledWith('e1');
  });
});

const DASHBOARD = {
  date: today,
  classes: 4,
  students: { total: 120 },
  people: { teachers: 10, staff: 4 },
  attendance: {
    working: true,
    holiday: null,
    students: { present: 100, late: 5, absent: 15, leave: 0, percent: 88, classesTaken: 4, classesTotal: 4 },
    teachers: { total: 10, present: 9, late: 0, absent: 1 },
  },
  attention: [
    { kind: 'fees_late', count: 3, amount: 4500 },
    { kind: 'followups_due', count: 2 },
  ],
  upcoming: [],
  period: {
    from: today,
    to: today,
    workingDays: 1,
    students: { admitted: 2, admittedBefore: 1 },
    attendance: { present: 100, late: 5, absent: 15, leave: 0, percent: 88, before: { absent: 10, percent: 85 } },
    teachers: { present: 9, late: 0, absent: 1, percent: 90, before: { percent: 90 } },
    absentClasses: [{ classId: 'c1', name: 'Class 5', absent: 6, marks: 30 }],
  },
};
const MONEY = { fees: 12000, refunds: 0, expenses: 3000, salary: 0, events: 500, in: 12500, out: 3000, net: 9500 };

describe("the school's home", () => {
  it('shows the figures of the days chosen, the money, what needs attention and where the money went', async () => {
    answers['/dashboard/school'] = DASHBOARD;
    answers['/dashboard/school/office'] = { from: today, to: today, money: { totals: MONEY, before: MONEY, spentOn: [{ head: 'Electricity', amount: 3000 }] }, inquiries: { asked: 5, askedBefore: 3, admitted: 1, admittedBefore: 0 } };
    await show(<AdminHome onProfile={jest.fn()} onAttendance={jest.fn()} />);
    const text = words();
    expect(text).toContain('88%');
    expect(text).toContain('Working day');
    expect(text).not.toContain('1 working day');
    expect(text).toContain('↑ 3 pts');
    expect(text).toContain('vs yesterday');
    expect(text).toContain('In Balance');
    expect(text).toContain('9 / 10');
    expect(text).toContain('₹12,000.00');
    expect(text).toContain('₹9,500.00');
    expect(text).toContain('3 students have late fees · ₹4,500');
    expect(text).toContain('2 admission inquiries need a follow-up call');
    expect(text).toContain('Class 5');
    expect(text).toContain('Electricity');
    await press('This Month');
    const month = asked.filter(a => a.url === '/dashboard/school').at(-1);
    expect(month?.params).toEqual({ from: `${today.slice(0, 8)}01`, to: today });
  });

  it('says New when nothing came in or went out on the days before, as the website does', async () => {
    signIn('accountant', ['accounts.reports']);
    const none = { ...MONEY, fees: 0, out: 0, net: 0 };
    answers['/dashboard/school'] = DASHBOARD;
    answers['/dashboard/school/office'] = { from: today, to: today, money: { totals: MONEY, before: none, spentOn: [] } };
    await show(<AdminHome onProfile={jest.fn()} onAttendance={jest.fn()} />);
    expect(words().match(/^New$/gm)).toHaveLength(2);
  });

  it('gives the accountant the day arrows and the money pages in one line', async () => {
    signIn('accountant', ['fees.view', 'fees.collect', 'fees.manage', 'expenses.view', 'expenses.manage', 'accounts.reports', 'events.view']);
    answers['/dashboard/school'] = DASHBOARD;
    answers['/dashboard/school/office'] = { from: today, to: today, money: { totals: MONEY, before: MONEY, spentOn: [] } };
    await show(<AdminHome onProfile={jest.fn()} onAttendance={jest.fn()} />);
    const shown = tree.root.findAll(n => typeof n.props.onPress === 'function').map(n => String(n.props.accessibilityLabel));
    expect(shown).toContain('Previous day');
    const at = ['Collect fee', 'Events', 'Fees', 'Expenses'].map(l => shown.indexOf(l));
    expect(at.every(i => i >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(shown).not.toContain('Fee structure');
    await press('Previous day');
    const day = asked.filter(a => a.url === '/dashboard/school').at(-1);
    expect(day?.params?.from).not.toBe(today);
    expect(day?.params?.to).toBe(day?.params?.from);
  });
});

describe("the front desk's home", () => {
  it('shows who came, the absent children with the parent to call and the calls to make', async () => {
    signIn('receptionist', ['attendance.view', 'attendance.teachers', 'inquiries.view', 'fees.collect']);
    answers['/attendance/staff/me'] = { date: today, status: 'present', checkedInTime: '08:10', lateByMinutes: null, school: { start: '08:00', end: '14:00' }, canCheckIn: false, why: null };
    answers['/dashboard/reception'] = {
      date: today,
      day: { working: true, holiday: null, start: '08:00', end: '14:00' },
      students: {
        total: 120,
        classes: 4,
        taken: 3,
        counts: { present: 100, late: 2, absent: 6, leave: 1 },
        notTaken: ['Class 3'],
        absent: [{ id: 's1', name: 'Asha Verma', admissionNumber: 'A1', className: 'Class 5', reason: null, parent: { name: 'Ravi Verma', relation: 'Father', mobile: '9876543210' } }],
      },
      teachers: { total: 2, counts: { present: 1, late: 0, absent: 0, leave: 0, not_in: 1 }, people: [{ id: 't1', name: 'Kavita Rao', post: 'Teacher', status: 'not_in', time: null, lateBy: null }] },
      staff: null,
      inquiries: { today: 2, followUpsDue: 1, followUps: [{ id: 'q1', number: 'INQ-1', parentName: 'Sunil Jain', childName: 'Riya', className: 'Class 1', mobile: '9811111111', nextFollowUp: today }] },
      fees: { collected: 4500, receipts: 2 },
      upcoming: null,
    };
    await show(<ReceptionHome onProfile={jest.fn()} onLeave={jest.fn()} />);
    const text = words();
    expect(text).toContain('102 / 120');
    expect(text).toContain('1 not in yet');
    expect(text).toContain('Not marked yet: Class 3');
    expect(text).toContain('Asha Verma · Class 5');
    expect(text).toContain('Father: Ravi Verma');
    expect(text).toContain('Sunil Jain · Riya');
    expect(text).toContain('₹4,500');
    expect(text).toContain('Kavita Rao');
  });
});
