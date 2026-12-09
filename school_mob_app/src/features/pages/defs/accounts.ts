/** The accountant's pages (docs/accounts.md): expenses, salary slips, the day book, and a person's own salary slips. */
import type { Tone } from '@/core/theme/theme';
import { accountsApi, type PaperKind } from '@/features/accounts/api';
import { SALARY_SLIPS } from '@/features/accounts/salarySlips';
import { addDays, initialsOf, todayInIndia } from '@/core/utils/dates';
import { dot, fullDay, plural, rupees, sentence } from '../format';
import { read } from '../http';
import type { PageDef, PRow } from '../types';

const monthOf = (day: string) => day.slice(0, 7);
const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
};
const monthEnd = (month: string) => addDays(`${shiftMonth(month, 1)}-01`, -1);
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
export const monthName = (month: string) =>
  `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

// ---- Expenses -----------------------------------------------------------------------------------------------------------------------------
interface Expense {
  id: string;
  number: string;
  date: string;
  head: string;
  title: string;
  vendorName: string | null;
  amount: number;
  mode: string;
  reference: string | null;
  billNumber: string | null;
  note: string | null;
  createdBy: string;
  status: 'valid' | 'cancelled';
  cancelled: { by: string; reason: string } | null;
}

interface ExpenseList {
  year: { name: string } | null;
  items: Expense[];
  hasMore: boolean;
  spent: number;
  count: number;
  byHead: { head: string; amount: number; count: number }[];
}

const expenseRow = (e: Expense): PRow => ({
  id: e.id,
  title: e.title,
  sub: dot(e.head, e.vendorName, fullDay(e.date)),
  tag: e.status === 'cancelled' ? 'Cancelled' : rupees(e.amount),
  tone: e.status === 'cancelled' ? 'red' : 'amber',
  details: (
    [
      ['Number', e.number],
      ['Amount', rupees(e.amount)],
      ['Paid by', dot(sentence(e.mode), e.reference)],
      ['Bill number', e.billNumber ?? ''],
      ['Written by', e.createdBy],
      ['Note', e.note ?? ''],
      [
        'Cancelled',
        e.cancelled ? `${e.cancelled.reason} (${e.cancelled.by})` : '',
      ],
    ] as [string, string][]
  ).filter(([, v]) => v),
  paper: { kind: 'expense-voucher', id: e.id },
});

export const expenses: PageDef = {
  title: 'Expenses',
  area: 'expenses',
  tabs: [
    { key: 'month', label: 'This month' },
    { key: 'last', label: 'Last month' },
    { key: 'year', label: 'This year' },
  ],
  search: 'Search by details or vendor',
  action: () => ({
    label: 'Add expense',
    icon: 'plus',
    needs: ['expenses.manage'],
    route: 'AddExpense',
  }),
  async load({ tab, page }) {
    const month = monthOf(todayInIndia());
    const range =
      tab === 'month'
        ? { from: `${month}-01`, to: monthEnd(month) }
        : tab === 'last'
        ? {
            from: `${shiftMonth(month, -1)}-01`,
            to: monthEnd(shiftMonth(month, -1)),
          }
        : {};
    const r = await read<ExpenseList>('/expenses', {
      ...range,
      page,
      show: 'valid',
    });
    const top = r.byHead[0];
    return {
      note: r.year ? `Academic year ${r.year.name}` : undefined,
      stats: [
        { value: rupees(r.spent), label: 'Spent', tone: 'red' },
        { value: r.count, label: plural(r.count, 'bill'), tone: 'amber' },
        {
          value: top ? top.head : '-',
          label: top ? rupees(top.amount) : 'Top head',
          tone: 'blue',
        },
      ],
      hasMore: r.hasMore,
      sections: [{ empty: 'No expense here.', rows: r.items.map(expenseRow) }],
    };
  },
};

// ---- Salary ---------------------------------------------------------------------------------------------------------------------------------
interface Slip {
  id: string;
  number: string;
  month: string;
  person: { name: string; post: string; type: string };
  daysInMonth: number;
  absentDays: number;
  leaveDays: number;
  unpaidDays: number;
  basic: number;
  gross: number;
  lossOfPay: number;
  deductions: { name: string; amount: number }[];
  deducted: number;
  adjustments: { name: string; amount: number }[];
  net: number;
  note: string | null;
  status: 'draft' | 'paid';
  paid: {
    on: string;
    mode: string;
    reference: string | null;
    by: string;
  } | null;
}

interface PayMonth {
  items: Slip[];
  totals: {
    slips: number;
    net: number;
    paid: number;
    toPay: number;
    paidCount: number;
    draftCount: number;
  };
}

interface PayPeople {
  items: {
    type: string;
    id: string;
    name: string;
    post: string;
    employeeCode: string | null;
    salary: { basic: number; gross: number } | null;
  }[];
  without: number;
  /** What the school pays a month: everyone working with a salary set (2026-12-07). */
  totals?: {
    teachers: { people: number; monthly: number };
    staff: { people: number; monthly: number };
    all: { people: number; monthly: number };
  };
}

const slipDetails = (s: Slip) =>
  (
    [
      ['Month', monthName(s.month)],
      [
        'Days',
        `${s.daysInMonth - s.unpaidDays} paid of ${s.daysInMonth} (${
          s.absentDays
        } absent, ${s.leaveDays} leave)`,
      ],
      ['Basic', rupees(s.basic)],
      ['Gross', rupees(s.gross)],
      ['Unpaid days cut', s.lossOfPay ? rupees(s.lossOfPay) : ''],
      ...s.deductions.map(d => [d.name, `- ${rupees(d.amount)}`]),
      ...s.adjustments.map(a => [
        a.name,
        `${a.amount < 0 ? '-' : '+'} ${rupees(Math.abs(a.amount))}`,
      ]),
      ['Net pay', rupees(s.net)],
      [
        'Paid',
        s.paid
          ? dot(fullDay(s.paid.on), sentence(s.paid.mode), s.paid.reference)
          : '',
      ],
      ['Note', s.note ?? ''],
    ] as [string, string][]
  ).filter(([, v]) => v);

const slipRow = (s: Slip, own = false): PRow => ({
  id: s.id,
  title: own ? monthName(s.month) : s.person.name,
  lead: own ? undefined : initialsOf(s.person.name),
  sub: own ? s.number : dot(s.person.post, s.number),
  tag: s.status === 'paid' ? 'Paid' : 'Not paid',
  tone: (s.status === 'paid' ? 'green' : 'amber') as Tone,
  details: slipDetails(s),
  paper: { kind: 'salary-slip', id: s.id },
  pay:
    !own && s.status === 'draft'
      ? { slipId: s.id, name: s.person.name, net: s.net }
      : undefined,
});

const PAY_TABS: Record<string, number> = { m0: 0, m1: -1, m2: -2 };

export const payroll: PageDef = {
  title: 'Payroll',
  area: 'payroll',
  // While slips are paused (2026-12-07) the page is only the salaries: one tab, so no tab bar.
  get tabs() {
    return SALARY_SLIPS.paused
      ? [{ key: 'setup', label: 'Salaries' }]
      : [
          { key: 'm0', label: 'This month' },
          { key: 'm1', label: 'Last month' },
          { key: 'm2', label: '2 months ago' },
          { key: 'setup', label: 'Set-up' },
        ];
  },
  search: 'Search by name',
  action: ({ tab }) => {
    if (tab === 'setup' || SALARY_SLIPS.paused) {
      return null;
    }
    const month = shiftMonth(monthOf(todayInIndia()), PAY_TABS[tab] ?? 0);
    return {
      label: `Make slips for ${monthName(month)}`,
      icon: 'file',
      needs: ['payroll.manage'],
      run: async () => {
        const r = await accountsApi.makeSlips(month);
        const parts = [
          r.made ? `${r.made} made` : '',
          r.updated ? `${r.updated} worked out again` : '',
          r.without.length
            ? `no salary set for ${r.without.slice(0, 3).join(', ')}`
            : '',
        ].filter(Boolean);
        return parts.length
          ? `Slips: ${parts.join(', ')}.`
          : 'Nothing new to make.';
      },
    };
  },
  async load({ tab }) {
    if (tab === 'setup' || SALARY_SLIPS.paused) {
      const p = await read<PayPeople>('/payroll/people', { show: 'working' });
      return {
        note:
          p.totals && p.without > 0
            ? `Salaries are set on the website. ${p.without} not set yet, not in the total.`
            : 'Salaries are set on the website.',
        stats: p.totals
          ? [
              {
                value: rupees(p.totals.all.monthly),
                label: 'Total a month',
                tone: 'blue',
              },
              {
                value: rupees(p.totals.teachers.monthly),
                label: 'Teachers',
                tone: 'green',
              },
              {
                value: rupees(p.totals.staff.monthly),
                label: 'Staff',
                tone: 'amber',
              },
            ]
          : [
              {
                value: p.items.length - p.without,
                label: 'With salary',
                tone: 'green',
              },
              { value: p.without, label: 'Not set', tone: 'amber' },
            ],
        sections: [
          {
            empty: 'Nobody here.',
            rows: p.items.map(i => ({
              id: `${i.type}:${i.id}`,
              title: i.name,
              lead: initialsOf(i.name),
              sub: dot(
                i.type === 'teacher' ? 'Teacher' : 'Staff',
                i.post,
                i.employeeCode,
              ),
              tag: i.salary ? rupees(i.salary.gross) : 'Not set',
              tone: (i.salary ? 'green' : 'amber') as Tone,
              details: i.salary
                ? ([
                    ['Basic', rupees(i.salary.basic)],
                    ['Gross a month', rupees(i.salary.gross)],
                  ] as [string, string][])
                : [],
            })),
          },
        ],
      };
    }
    const month = shiftMonth(monthOf(todayInIndia()), PAY_TABS[tab] ?? 0);
    const m = await read<PayMonth>(`/payroll/months/${month}`);
    return {
      note: monthName(month),
      stats: [
        { value: rupees(m.totals.net), label: 'Net salary', tone: 'blue' },
        { value: rupees(m.totals.paid), label: 'Paid', tone: 'green' },
        { value: rupees(m.totals.toPay), label: 'To pay', tone: 'amber' },
      ],
      sections: [
        {
          empty: 'No slip yet. Press Make slips above.',
          rows: m.items.map(s => slipRow(s)),
        },
      ],
    };
  },
};

export const mySalary: PageDef = {
  title: 'My salary',
  area: 'payroll',
  async load() {
    const r = await read<{ items: Slip[] }>('/payroll/mine');
    return {
      sections: [
        {
          empty: 'Your slip appears here once the school has paid your salary.',
          rows: r.items.map(s => slipRow(s, true)),
        },
      ],
    };
  },
};

// ---- Day book -------------------------------------------------------------------------------------------------------------------------------
interface DayBook {
  totals: {
    fees: number;
    expenses: number;
    salary: number;
    in: number;
    out: number;
    net: number;
  };
  cashInHand: number;
  entries: {
    date: string;
    type: 'fee' | 'refund' | 'expense' | 'salary' | 'event';
    number: string;
    title: string;
    detail: string;
    mode: string;
    in: number;
    out: number;
    paper: { kind: PaperKind; id: string; sub?: string } | null;
    by: string;
  }[];
  truncated: boolean;
}

const TYPE: Record<string, { label: string; tone: Tone }> = {
  fee: { label: 'Fee', tone: 'green' },
  refund: { label: 'Returned', tone: 'amber' },
  expense: { label: 'Expense', tone: 'red' },
  salary: { label: 'Salary', tone: 'blue' },
  // Events and functions (2026-12-07): their money is apart from the fees.
  event: { label: 'Event', tone: 'violet' },
};

export const dayBook: PageDef = {
  title: 'Day book',
  area: 'accounts',
  tabs: [
    { key: 'today', label: 'Today' },
    { key: 'yesterday', label: 'Yesterday' },
    { key: 'month', label: 'This month' },
  ],
  async load({ tab }) {
    const today = todayInIndia();
    const range =
      tab === 'today'
        ? { from: today, to: today }
        : tab === 'yesterday'
        ? { from: addDays(today, -1), to: addDays(today, -1) }
        : { from: `${monthOf(today)}-01`, to: today };
    const b = await read<DayBook>('/accounts/day-book', range);
    return {
      note: `Cash in hand ${rupees(b.cashInHand)}${
        b.truncated
          ? '. Only the first lines are shown: choose fewer days.'
          : ''
      }`,
      stats: [
        { value: rupees(b.totals.in), label: 'Money in', tone: 'green' },
        { value: rupees(b.totals.out), label: 'Money out', tone: 'red' },
        { value: rupees(b.totals.net), label: 'Net', tone: 'blue' },
      ],
      sections: [
        {
          empty: 'No money moved in these days.',
          rows: b.entries.map((e, i) => ({
            id: `${e.number}-${i}`,
            title: e.title,
            sub: dot(TYPE[e.type].label, e.detail, fullDay(e.date)),
            tag: e.in ? `+ ${rupees(e.in)}` : `- ${rupees(e.out)}`,
            tone: TYPE[e.type].tone,
            details: (
              [
                ['Number', e.number],
                ['Paid by', sentence(e.mode)],
                ['Taken by', e.by],
              ] as [string, string][]
            ).filter(([, v]) => v),
            paper: e.paper
              ? { kind: e.paper.kind, id: e.paper.id, sub: e.paper.sub }
              : undefined,
          })),
        },
      ],
    };
  },
};
