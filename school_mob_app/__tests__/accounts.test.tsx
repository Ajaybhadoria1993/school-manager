/** The accountant's desk on the phone (docs/accounts.md): expenses, salary slips, the day book, My salary, collecting a fee and sending its receipt. */
import React from 'react';
import { Linking, Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { todayInIndia } from '@/core/utils/dates';
import { SALARY_SLIPS } from '@/features/accounts/salarySlips';
import { CollectFeeScreen } from '@/features/accounts/ui/CollectFeeScreen';
import { StudentFeesCard } from '@/features/accounts/ui/FeeAccountParts';
import { StudentFeesScreen } from '@/features/accounts/ui/StudentFeesScreen';
import { menuFor } from '@/features/more/menu';
import { PageViewScreen } from '@/features/pages/ui/PageViewScreen';

const mockNavigate = jest.fn();
jest.mock('@/navigation/routes', () => ({
  useRootNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));

const month = todayInIndia().slice(0, 7);

const slip = {
  id: 's1',
  number: 'SAL/2026-27/0001',
  month,
  person: { name: 'Kavita Rao', post: 'Teacher', type: 'teacher' },
  daysInMonth: 31,
  absentDays: 2,
  leaveDays: 0,
  unpaidDays: 1,
  basic: 30000,
  gross: 35000,
  lossOfPay: 1129.03,
  deductions: [{ name: 'Provident fund', amount: 3600 }],
  deducted: 3600,
  adjustments: [],
  net: 30270.97,
  note: null,
  status: 'draft',
  paid: null,
};

const answers: Record<string, unknown> = {
  '/expenses': {
    year: { name: '2026-27' },
    items: [
      {
        id: 'e1',
        number: 'EXP/2026-27/0001',
        date: `${month}-03`,
        head: 'Electricity',
        title: 'November electricity bill',
        vendorName: 'City Power',
        amount: 8450,
        mode: 'bank_transfer',
        reference: 'TXN9981',
        billNumber: 'B-77',
        note: null,
        createdBy: 'Meena',
        status: 'valid',
        cancelled: null,
      },
    ],
    hasMore: false,
    spent: 8450,
    count: 1,
    byHead: [{ head: 'Electricity', amount: 8450, count: 1 }],
  },
  [`/payroll/months/${month}`]: {
    items: [slip],
    totals: { slips: 1, net: 30270.97, paid: 0, toPay: 30270.97, paidCount: 0, draftCount: 1 },
  },
  '/payroll/people': {
    items: [{ type: 'staff', id: 'f1', name: 'Ramesh Peon', post: 'Peon', employeeCode: null, salary: null }],
    without: 1,
  },
  '/payroll/mine': { items: [{ ...slip, status: 'paid', paid: { on: `${month}-05`, mode: 'cash', reference: null, by: 'Meena' } }] },
  '/accounts/day-book': {
    totals: { fees: 5000, expenses: 1200, salary: 0, in: 5000, out: 1200, net: 3800 },
    cashInHand: 3800,
    truncated: false,
    entries: [
      { date: `${month}-07`, type: 'fee', number: 'REC/2026-27/0001', title: 'Asha Verma', detail: 'Tuition fee', mode: 'cash', in: 5000, out: 0, paper: { kind: 'fee-receipt', id: 'p1' }, by: 'Meena' },
    ],
  },
  '/fees/students': {
    year: { name: '2026-27' },
    summary: { total: 12000, paid: 9500, due: 2500, dueNow: 2500, late: 0, today: 0, students: 1 },
    classes: [],
    items: [
      { studentId: 'st1', name: 'Riya Sharma', admissionNumber: 'A1', classLabel: 'Class 5', due: 2500, dueNow: 2500, late: 0, previousDue: 0, total: 12000, paid: 9500, left: false, guardian: { name: 'Mr Sharma', mobile: '9876500000' } },
    ],
    count: 1,
    page: 1,
    pageSize: 30,
  },
};

// The student's fee account (GET /fees/students/:id): a late tuition fee with its late fine, one receipt.
const baseAccount = {
  student: { id: 'st1', name: 'Riya Sharma', classLabel: 'Class 5', guardians: [{ name: 'Mr Sharma', mobile: '9876500000' }] },
  year: { id: 'y1', name: '2026-27' },
  today: todayInIndia(),
  totals: { total: 12000, discount: 0, paid: 9500, due: 2500, dueNow: 2500, late: 2500, advance: 0, pending: 0 },
  lines: [
    { id: 'l1', kind: 'tuition', name: 'Tuition fee', dueDate: `${month}-01`, net: 2400, paid: 0, due: 2400, status: 'late' },
    { id: 'l2', kind: 'fine', name: 'Late fine: Tuition fee', dueDate: `${month}-01`, net: 100, paid: 0, due: 100, status: 'late' },
  ],
  payments: [{ id: 'p9', number: 'REC/2026-27/0009', paidOn: `${month}-01`, mode: 'cash', reference: null, amount: 1000, status: 'valid' }],
  discount: null,
  onceOffer: null,
  bus: null,
  siblings: [],
  staffWard: null,
};

const asked: { method: string; url: string; params: Record<string, unknown>; body: unknown }[] = [];
let refuse: { status: number; body: unknown } | null = null;

function serve() {
  authedApi.defaults.adapter = async config => {
    const url = String(config.url);
    const method = String(config.method ?? 'get').toLowerCase();
    asked.push({ method, url, params: (config.params ?? {}) as Record<string, unknown>, body: config.data ? JSON.parse(String(config.data)) : undefined });
    if (refuse && method !== 'get') {
      throw Object.assign(new Error('refused'), { config, isAxiosError: true, response: { status: refuse.status, data: refuse.body, headers: {}, config } });
    }
    const data =
      method === 'post' && url === '/fees/students/st1/payments'
        ? { receiptId: 'p10' }
        : method === 'post' && url.endsWith('/share')
        ? { url: 'https://school.example/api/v1/shared/tok', expiresAt: '2027-01-06', fileName: 'Receipt.pdf', told: 2 }
        : method === 'post' && url.endsWith('/generate')
        ? { made: 1, updated: 0, kept: 0, without: [] }
        : answers[url] ?? { items: [] };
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
const type = async (label: string, text: string) => {
  const box = tree.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onChangeText === 'function').at(0);
  expect(box).toBeDefined();
  await act(async () => box?.props.onChangeText(text));
};
const openRow = async () => {
  const row = tree.root.findAll(n => n.props.accessibilityRole === 'button' && typeof n.props.onPress === 'function' && n.props.accessibilityLabel === undefined).at(-1) ??
    tree.root.findAll(n => typeof n.props.onPress === 'function' && n.props.title !== undefined).at(-1);
  await act(async () => row?.props.onPress());
  await settle();
};

const queryClient = () => new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
async function showPage(title: string) {
  client = queryClient();
  await act(async () => {
    tree = ReactTestRenderer.create(
      <QueryClientProvider client={client}>
        <PageViewScreen title={title} />
      </QueryClientProvider>,
    );
  });
  await settle();
}

const signIn = (role: AuthUser['role'] = 'school_admin', permissions?: string[]) =>
  useSession.setState({
    user: { id: 'me', name: 'Anuj', role, tenantId: 's1', ...(permissions ? { permissions } : {}) } as AuthUser,
    tenant: { id: 's1', name: 'Sunrise School', isActive: true, approvalStatus: 'approved' },
  });

beforeEach(() => {
  asked.length = 0;
  refuse = null;
  mockNavigate.mockClear();
  answers['/fees/students/st1'] = baseAccount;
  serve();
  signIn();
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
  jest.restoreAllMocks();
});

describe('Expenses', () => {
  it('shows what was spent with the bill, and opens a row to the voucher buttons', async () => {
    await showPage('Expenses');
    expect(words()).toContain('November electricity bill');
    expect(words()).toContain('₹8,450');
    expect(words()).toContain('Electricity');
    expect(words()).not.toContain('Open PDF');
    await openRow();
    expect(words()).toContain('TXN9981');
    expect(words()).toContain('Open PDF');
    expect(words()).not.toContain('WhatsApp'); // a voucher has no parent to send to
  });

  it('has an Add expense button for whoever may write expenses, and opens its screen', async () => {
    await showPage('Expenses');
    await press('Add expense');
    expect(mockNavigate).toHaveBeenCalledWith('AddExpense');
  });

  it('a person who may only look has no Add expense', async () => {
    signIn('accountant', ['expenses.view']);
    await showPage('Expenses');
    expect(words()).toContain('November electricity bill');
    expect(tree.root.findAll(n => n.props.accessibilityLabel === 'Add expense')).toHaveLength(0);
  });

  it('asks for the days of the open tab', async () => {
    await showPage('Expenses');
    const call = asked.find(a => a.url === '/expenses');
    expect(call?.params.from).toBe(`${month}-01`);
    expect(String(call?.params.to).startsWith(month)).toBe(true);
  });
});

describe('Payroll while salary slips are paused (2026-12-07)', () => {
  it('shows only the salaries with what the school pays a month, and no Make slips', async () => {
    answers['/payroll/people'] = {
      ...(answers['/payroll/people'] as object),
      totals: { teachers: { people: 12, monthly: 360000 }, staff: { people: 5, monthly: 62500 }, all: { people: 17, monthly: 422500 } },
    };
    try {
      await showPage('Payroll');
      expect(words()).toContain('Ramesh Peon');
      expect(tree.root.findAll(n => n.props.accessibilityLabel === 'Total a month: ₹4,22,500').length).toBeGreaterThan(0);
      expect(tree.root.findAll(n => n.props.accessibilityLabel === 'Teachers: ₹3,60,000').length).toBeGreaterThan(0);
      expect(words()).toContain('1 not set yet, not in the total');
      expect(words()).not.toContain('This month');
      expect(tree.root.findAll(n => String(n.props.accessibilityLabel ?? '').startsWith('Make slips'))).toHaveLength(0);
      expect(asked.map(a => a.url)).not.toContain(`/payroll/months/${month}`);
    } finally {
      delete (answers['/payroll/people'] as { totals?: unknown }).totals;
    }
  });
});

// Slips as they work when switched on again (SALARY_SLIPS.paused = false).
describe('Payroll', () => {
  beforeEach(() => {
    SALARY_SLIPS.paused = false;
  });
  afterEach(() => {
    SALARY_SLIPS.paused = true;
  });
  it('shows the month with what is paid and to pay, and the slip with its figures', async () => {
    await showPage('Payroll');
    expect(words()).toContain('Kavita Rao');
    expect(words()).toContain('Not paid');
    expect(words()).toContain('₹30,271');
    await openRow();
    expect(words()).toContain('Provident fund');
    expect(words()).toContain('Open PDF');
    expect(words()).toContain('Pay ₹30,271');
  });

  it('Pay opens the pay screen for that slip', async () => {
    await showPage('Payroll');
    await openRow();
    await press('Pay ₹30,271');
    expect(mockNavigate).toHaveBeenCalledWith('PaySalary', { slipId: 's1', name: 'Kavita Rao', net: 30270.97 });
  });

  it('Make slips asks the server once for the open month and says what was made', async () => {
    await showPage('Payroll');
    const label = tree.root.findAll(n => String(n.props.accessibilityLabel ?? '').startsWith('Make slips for')).at(-1)?.props.accessibilityLabel;
    expect(label).toBeDefined();
    await press(label);
    const posts = asked.filter(a => a.method === 'post');
    expect(posts.map(p => p.url)).toEqual([`/payroll/months/${month}/generate`]);
  });

  it('the Set-up tab lists who has no salary, read only', async () => {
    await showPage('Payroll');
    await press('Set-up');
    expect(words()).toContain('Ramesh Peon');
    expect(words()).toContain('Not set');
    expect(words()).toContain('Salaries are set on the website.');
  });

  it('a person who may only look has no Pay button and no Make slips', async () => {
    signIn('accountant', ['payroll.view']);
    await showPage('Payroll');
    await openRow();
    expect(words()).toContain('Open PDF');
    expect(words()).not.toContain('Pay ₹');
    expect(tree.root.findAll(n => String(n.props.accessibilityLabel ?? '').startsWith('Make slips'))).toHaveLength(0);
  });
});

describe('Day book and My salary', () => {
  it('the day book shows money in and out, and a line opens to its paper', async () => {
    await showPage('Day book');
    expect(words()).toContain('Asha Verma');
    expect(words()).toContain('+ ₹5,000');
    expect(words()).toContain('Cash in hand ₹3,800');
    await openRow();
    expect(words()).toContain('Open PDF');
  });

  it('My salary lists the person’s own paid slips with a PDF', async () => {
    signIn('teacher', ['calendar.view']);
    await showPage('My salary');
    expect(words()).toContain('Paid');
    await openRow();
    expect(words()).toContain('Open PDF');
  });
});

describe('money with a minus', () => {
  it('writes the minus before the rupee sign', () => {
    const { rupees } = require('@/features/pages/format');
    expect(rupees(-45545.16)).toBe('-₹45,545');
    expect(rupees(8450)).toBe('₹8,450');
  });
});

describe('who sees what under More', () => {
  const titles = (user: AuthUser) => menuFor(user).flatMap(g => g.entries.map(e => e.title));
  it('the accountant, with the desk she was given, finds Expenses, Payroll and Day book and her own salary', () => {
    const user = { id: 'u', name: 'M', role: 'accountant', tenantId: 's1', permissions: ['fees.collect', 'expenses.view', 'payroll.view', 'accounts.reports'] } as AuthUser;
    const all = titles(user);
    for (const t of ['Student fees', 'Expenses', 'Payroll', 'Day book', 'My salary']) expect(all).toContain(t);
  });
  it('a teacher has My salary and nothing of the accountant’s desk; the principal has the desk but no My salary', () => {
    const teacher = titles({ id: 't', name: 'T', role: 'teacher', tenantId: 's1', permissions: ['calendar.view'] } as AuthUser);
    expect(teacher).toContain('My salary');
    expect(teacher).not.toContain('Payroll');
    const head = titles({ id: 'p', name: 'P', role: 'principal', tenantId: 's1' } as AuthUser);
    expect(head).toEqual(expect.arrayContaining(['Expenses', 'Payroll', 'Day book']));
    expect(head).not.toContain('My salary');
  });
});

describe('collecting a fee', () => {
  it('a student who owes shows Collect fee, which opens the screen with what is due', async () => {
    await showPage('Student fees');
    await press('Due');
    await openRow();
    expect(words()).toContain('REC/2026-27/0009'); // the earlier receipt, to send again
    await press('Collect fee');
    expect(mockNavigate).toHaveBeenCalledWith('CollectFee', { studentId: 'st1', name: 'Riya Sharma', dueNow: 2500, mobile: '9876500000' });
  });

  async function screen(dueNow = 2500) {
    client = queryClient();
    await act(async () => {
      tree = ReactTestRenderer.create(
        <QueryClientProvider client={client}>
          <CollectFeeScreen studentId="st1" name="Riya Sharma" dueNow={dueNow} mobile="9876500000" onBack={jest.fn()} />
        </QueryClientProvider>,
      );
    });
    await settle();
  }

  const posts = () => asked.filter(a => a.method === 'post' && a.url === '/fees/students/st1/payments');

  it('asks what is missing and sends nothing, then saves and offers the receipt', async () => {
    await screen(0);
    // What is asked now, fee by fee: the late fine is a fee of its own.
    expect(words()).toContain('Late fine: Tuition fee');
    expect(words()).toContain('Tuition fee');
    await type('Amount (₹) *', '');
    await press('Save payment');
    expect(words()).toContain('Enter the amount');
    expect(asked.filter(a => a.method === 'post')).toHaveLength(0);
    await type('Amount (₹) *', '2500');
    await press('Save payment');
    const post = asked.find(a => a.method === 'post');
    expect(post?.url).toBe('/fees/students/st1/payments');
    expect(post?.body).toMatchObject({ amount: 2500, mode: 'cash', paidOn: todayInIndia(), yearId: 'y1' });
    expect((post?.body as { key: string }).key).toMatch(/^[A-Za-z0-9-]{16,64}$/);
    expect(post?.body).not.toHaveProperty('advance');
    expect(words()).toContain('₹2,500 received for Riya Sharma');
    expect(words()).toContain('Open PDF');
    expect(words()).toContain('WhatsApp');
    expect(words()).toContain('Send to app');
  });

  it('shows the server’s refusal and does not offer a receipt', async () => {
    refuse = { status: 409, body: { success: false, message: 'This year is closed', code: 'YEAR_READ_ONLY' } };
    await screen();
    await press('Save payment');
    expect(words()).toContain('This year is closed');
    expect(words()).not.toContain('received for');
  });

  it('the receipt goes out as a link: PDF opens it, WhatsApp writes it to the parent, Send to app tells the parents', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await screen();
    const amount = tree.root.findAll(n => n.props.accessibilityLabel === 'Amount (₹) *' && typeof n.props.onChangeText === 'function').at(0);
    await act(async () => amount?.props.onChangeText('1000'));
    await press('Save payment');
    await press('Open PDF');
    expect(open).toHaveBeenLastCalledWith('https://school.example/api/v1/shared/tok');
    await press('WhatsApp');
    const wa = String(open.mock.calls.at(-1)?.[0]);
    expect(wa.startsWith('https://wa.me/919876500000?text=')).toBe(true);
    expect(decodeURIComponent(wa)).toContain('https://school.example/api/v1/shared/tok');
    await press('Send to app');
    const shares = asked.filter(a => a.url === '/accounts/papers/fee-receipt/p10/share');
    expect(shares.map(s => (s.body as { notify: boolean }).notify)).toEqual([false, false, true]);
  });

  it('Save pressed again after a failure sends the same payment key, so no second receipt is made', async () => {
    refuse = { status: 503, body: { success: false, message: 'Server busy' } };
    await screen();
    await press('Save payment');
    expect(words()).toContain('Server busy');
    refuse = null;
    await press('Save payment');
    const keys = posts().map(p => (p.body as { key: string }).key);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
    expect(words()).toContain('₹2,500 received for Riya Sharma');
  });

  it('more than is owed is refused until the school says to keep it as advance', async () => {
    await screen();
    await type('Amount (₹) *', '3000');
    await press('Save payment');
    expect(words()).toContain('The amount is more than the ₹2,500 still to pay');
    expect(posts()).toHaveLength(0);
    const keep = tree.root.findAll(n => n.props.accessibilityLabel === 'Keep ₹500 as advance' && typeof n.props.onValueChange === 'function').at(0);
    expect(keep).toBeDefined();
    await act(async () => keep?.props.onValueChange(true));
    await press('Save payment');
    expect(posts()[0]?.body).toMatchObject({ amount: 3000, advance: true });
  });

  it('a cheque already waiting is not counted twice: what it covers cannot be paid again', async () => {
    answers['/fees/students/st1'] = { ...baseAccount, totals: { ...baseAccount.totals, pending: 2000 } };
    await screen();
    expect(words()).toContain('Cheque not cleared yet: ₹2,000');
    await press('Save payment');
    expect(words()).toContain('The amount is more than the ₹500 still to pay (₹2,000 is by a cheque not cleared yet)');
    expect(posts()).toHaveLength(0);
  });

  it('a cheque needs its number, is said to count when cleared, and is saved as a cheque', async () => {
    await screen();
    const paidBy = tree.root.findAll(n => typeof n.props.onChange === 'function' && n.props.label === 'Paid by *').at(0);
    await act(async () => paidBy?.props.onChange('cheque'));
    await settle();
    expect(words()).toContain('Counted when you mark the cheque cleared. Until then the fees stay due.');
    await press('Save payment');
    expect(words()).toContain('Enter the cheque number');
    expect(posts()).toHaveLength(0);
    await type('Cheque number *', '004512');
    await press('Save payment');
    expect(posts()[0]?.body).toMatchObject({ mode: 'cheque', reference: '004512' });
    expect(words()).toContain('₹2,500 saved for Riya Sharma');
    expect(words()).not.toContain('received for');
  });

  it('only the school admin and the principal write an earlier day; the accountant enters today', async () => {
    await screen();
    expect(tree.root.findAll(n => n.props.accessibilityLabel === 'Paid on * day').length).toBeGreaterThan(0);
    await act(async () => tree.unmount());
    signIn('accountant', ['fees.collect']);
    await screen();
    expect(tree.root.findAll(n => n.props.accessibilityLabel === 'Paid on * day')).toHaveLength(0);
    expect(words()).toContain('Today, ');
    await press('Save payment');
    expect(posts()[0]?.body).toMatchObject({ paidOn: todayInIndia() });
  });

  it('shows the bus fee, a discount, a sibling and the staff member whose child it is', async () => {
    answers['/fees/students/st1'] = {
      ...baseAccount,
      discount: { mode: 'percent', value: 10, reason: 'Sibling', amount: 1200 },
      bus: { way: 'months', amount: 800, months: ['2026-11', '2026-12'] },
      siblings: [{ id: 'st2', name: 'Aman Sharma', classLabel: 'Class 2' }],
      staffWard: { name: 'Ramesh Sharma', kind: 'teacher', relation: 'child' },
    };
    await screen();
    const said = words();
    expect(said).toContain('Discount 10%: ₹1,200 (Sibling)');
    expect(said).toContain('Bus fee: ₹800 a month, 2 months');
    expect(said).toContain('Sibling in this school: Aman Sharma (Class 2)');
    expect(said).toContain('Child of Ramesh Sharma (teacher)');
  });
});

describe('the opened fee row: cheques and late fines', () => {
  const waiting = { id: 'p10', number: 'REC/2026-27/0010', paidOn: `${month}-02`, mode: 'cheque', reference: '004512', amount: 2000, status: 'pending' };
  async function openRiya() {
    answers['/fees/students/st1'] = { ...baseAccount, totals: { ...baseAccount.totals, pending: 2000 }, payments: [...baseAccount.payments, waiting] };
    await showPage('Student fees');
    await press('Due');
    await openRow();
  }

  it('a cheque waiting shows Not cleared; Cleared tells the server', async () => {
    await openRiya();
    expect(words()).toContain('REC/2026-27/0010 · ₹2,000 · Not cleared');
    await press('Cleared: receipt REC/2026-27/0010');
    expect(asked.some(a => a.method === 'post' && a.url === '/fees/students/st1/payments/p10/clear')).toBe(true);
  });

  it('Bounced asks why (and a charge) before it sends anything', async () => {
    await openRiya();
    await press('Bounced: receipt REC/2026-27/0010');
    await press('Save');
    expect(words()).toContain('Say why it came back');
    expect(asked.some(a => a.url.endsWith('/bounce'))).toBe(false);
    await type('Reason', 'Not enough money');
    await type('Bounce charge (₹)', '250');
    await press('Save');
    expect(asked.find(a => a.url === '/fees/students/st1/payments/p10/bounce')?.body).toEqual({ reason: 'Not enough money', charge: 250 });
  });

  it('a late fine is let go with a reason', async () => {
    await openRiya();
    await press('Let go: Late fine: Tuition fee');
    await type('Reason', 'Parent was in hospital');
    await press('Save');
    expect(asked.find(a => a.method === 'put')).toMatchObject({ url: '/fees/students/st1/fines/l2/waive', body: { reason: 'Parent was in hospital' } });
  });

  it('whoever may only collect sees no Cleared, Bounced or Let go', async () => {
    signIn('accountant', ['fees.view', 'fees.collect']);
    await openRiya();
    expect(words()).toContain('Not cleared');
    expect(words()).not.toContain('Cleared');
    expect(words()).not.toContain('Let go');
    expect(words()).not.toContain('Bounced');
  });
});

// 2026-12-07, owner: "mobile app mein bhi student page par fees dikhao": a card on the student's page and a fees screen of the student's own.
describe("a student's fees from their page", () => {
  const later = { id: 'l3', kind: 'tuition', name: 'Tuition fee: January', dueDate: '2099-01-10', net: 3000, paid: 0, due: 3000, status: 'upcoming' };
  async function render(el: React.ReactElement) {
    client = queryClient();
    await act(async () => {
      tree = ReactTestRenderer.create(<QueryClientProvider client={client}>{el}</QueryClientProvider>);
    });
    await settle();
  }
  const feeAsks = () => asked.filter(a => a.url.startsWith('/fees/'));

  it('the card on the student page says the total, what is paid, what is left and the next fee with its day; Open fees opens the screen', async () => {
    answers['/fees/students/st1'] = { ...baseAccount, lines: [...baseAccount.lines, later], totals: { ...baseAccount.totals, total: 15000, due: 5500 } };
    const onOpen = jest.fn();
    await render(<StudentFeesCard studentId="st1" onOpen={onOpen} />);
    const said = words();
    for (const w of ['Fees 2026-27', 'Total fee', '₹15,000', 'Paid', '₹9,500', 'Still to pay', '₹5,500', '₹2,500 to pay now, ₹2,500 late', 'Next fee', '₹3,000', 'Due on 10 Jan 2099']) {
      expect(said).toContain(w);
    }
    await press('Open fees');
    expect(onOpen).toHaveBeenCalled();
  });

  it('says All paid when nothing is left', async () => {
    answers['/fees/students/st1'] = {
      ...baseAccount,
      lines: baseAccount.lines.map(l => ({ ...l, paid: l.net, due: 0, status: 'paid' })),
      totals: { ...baseAccount.totals, paid: 12000, due: 0, dueNow: 0, late: 0 },
    };
    await render(<StudentFeesCard studentId="st1" onOpen={jest.fn()} />);
    expect(words()).toContain('All paid');
  });

  it('a teacher gets no card and the fees are not asked for', async () => {
    signIn('teacher', ['students.view', 'calendar.view']);
    await render(<StudentFeesCard studentId="st1" onOpen={jest.fn()} />);
    expect(words()).not.toContain('Fees');
    expect(feeAsks()).toHaveLength(0);
  });

  it("the fees screen has the figures, the fees asked now, the receipts and Collect fee with the parent's number", async () => {
    const onCollect = jest.fn();
    await render(<StudentFeesScreen studentId="st1" name="Riya Sharma" onBack={jest.fn()} onCollect={onCollect} />);
    const said = words();
    expect(said).toContain('Late fine: Tuition fee');
    expect(said).toContain('REC/2026-27/0009');
    expect(said).toContain('Let go');
    await press('Collect fee');
    expect(onCollect).toHaveBeenCalledWith({ studentId: 'st1', name: 'Riya Sharma', dueNow: 2500, mobile: '9876500000' });
  });

  it('the vice principal, who may only look, sees the fees but cannot collect, clear or let go', async () => {
    signIn('staff', ['calendar.view', 'fees.view']);
    answers['/fees/students/st1'] = {
      ...baseAccount,
      payments: [...baseAccount.payments, { id: 'p10', number: 'REC/2026-27/0010', paidOn: `${month}-02`, mode: 'cheque', reference: '1', amount: 2000, status: 'pending' }],
    };
    await render(<StudentFeesCard studentId="st1" onOpen={jest.fn()} />);
    expect(words()).toContain('Total fee');
    await act(async () => tree.unmount());
    await render(<StudentFeesScreen studentId="st1" name="Riya Sharma" onBack={jest.fn()} onCollect={jest.fn()} />);
    const said = words();
    expect(said).toContain('Not cleared');
    for (const w of ['Collect fee', 'Take advance', 'Let go', 'Bounced']) {
      expect(said).not.toContain(w);
    }
    expect(tree.root.findAll(n => n.props.accessibilityLabel === 'Cleared: receipt REC/2026-27/0010')).toHaveLength(0);
  });
});
