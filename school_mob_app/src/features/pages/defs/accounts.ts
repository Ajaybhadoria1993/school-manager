/** The accountant's pages (docs/accounts.md): expenses, salary slips, the day book, and a person's own salary slips. */
import type { Tone } from '@/core/theme/theme';
import {
  accountsApi,
  downloadDayBook,
  type PaperKind,
} from '@/features/accounts/api';
import {
  askCancelExpense,
  askGiveAll,
  askGiveSalary,
  askSalary,
  askUndoSalary,
  askVendor,
  askVendorUse,
  type Vendor,
} from '@/features/accounts/asks';
import { SALARY_SLIPS } from '@/features/accounts/salarySlips';
import { MONTH_NAMES, shiftMonth } from '@/core/utils/dateRange';
import { initialsOf, todayInIndia } from '@/core/utils/dates';
import { dot, fullDay, plural, rupees, sentence } from '../format';
import { read } from '../http';
import type { PageDef, PRow, PView } from '../types';

const monthOf = (day: string) => day.slice(0, 7);
export const monthName = (month: string) =>
  `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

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
  actions:
    e.status === 'valid'
      ? [
          {
            label: 'Cancel expense',
            icon: 'close',
            needs: ['expenses.manage'],
            ask: () => askCancelExpense(e),
          },
        ]
      : undefined,
});

const vendorRow = (v: Vendor): PRow => ({
  id: v.id,
  title: v.name,
  lead: initialsOf(v.name),
  sub: dot(plural(v.bills ?? 0, 'bill'), v.mobile),
  tag: rupees(v.paid ?? 0),
  tone: v.active ? 'green' : 'grey',
  details: (
    [
      ['Paid so far', rupees(v.paid ?? 0)],
      ['GST number', v.gstin ?? ''],
      ['Address', v.address ?? ''],
      ['Note', v.note ?? ''],
    ] as [string, string][]
  ).filter(([, value]) => value),
  call: v.mobile ?? undefined,
  actions: [
    {
      label: 'Change',
      icon: 'pencil',
      needs: ['expenses.manage'],
      ask: () => askVendor(v),
    },
    {
      label: v.active ? 'Stop using' : 'Use again',
      needs: ['expenses.manage'],
      ask: () => askVendorUse(v),
    },
  ],
});

export const expenses: PageDef = {
  title: 'Expenses',
  area: 'expenses',
  tabs: [
    { key: 'spent', label: 'Expenses' },
    { key: 'vendors', label: 'Vendors' },
  ],
  range: { start: 'month', noFuture: true, on: tab => tab === 'spent' },
  picks: tab =>
    tab === 'spent'
      ? [
          {
            key: 'head',
            all: 'All heads',
            load: async () =>
              (await accountsApi.options()).heads.map(h => ({
                id: h,
                name: h,
              })),
          },
          {
            key: 'show',
            all: 'Not cancelled',
            load: async () => [{ id: 'cancelled', name: 'Cancelled' }],
          },
        ]
      : [
          {
            key: 'vendors',
            all: 'In use',
            load: async () => [{ id: 'inactive', name: 'Not in use' }],
          },
        ],
  search: 'Search by details or vendor',
  serverSearch: true,
  action: ({ tab }) =>
    tab === 'vendors'
      ? {
          label: 'Add vendor',
          icon: 'plus',
          needs: ['expenses.manage'],
          ask: () => askVendor(),
        }
      : {
          label: 'Add expense',
          icon: 'plus',
          needs: ['expenses.manage'],
          route: 'AddExpense',
        },
  async load({ tab, page, from, to, picked, search }) {
    if (tab === 'vendors') {
      const { items } = await read<{ items: Vendor[] }>('/expenses/vendors', {
        show: picked.vendors ?? 'active',
      });
      const words = (search ?? '').toLowerCase();
      return {
        sections: [
          {
            empty: words ? 'Nothing matches.' : 'No vendor here.',
            rows: items
              .filter(v =>
                `${v.name} ${v.mobile ?? ''}`.toLowerCase().includes(words),
              )
              .map(vendorRow),
          },
        ],
      };
    }
    const r = await read<ExpenseList>('/expenses', {
      from,
      to,
      page,
      head: picked.head,
      q: search,
      show: picked.show ?? 'valid',
    });
    const top = r.byHead[0];
    return {
      stats: [
        { value: rupees(r.spent), label: 'Spent', tone: 'red' },
        {
          value: r.count,
          label: r.count === 1 ? 'Bill' : 'Bills',
          tone: 'blue',
          icon: 'file',
        },
        {
          label: 'Biggest head',
          value: top ? rupees(top.amount) : '-',
          note: top?.head,
          tone: 'amber',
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
    paid?: {
      id: string;
      amount: number;
      /** The latest payment (what Undo takes back), and what is still to be given for the month. */
      last: number;
      left: number;
      on: string;
      mode: string;
      /** Whether you can undo it now: within the 24 hours, or at any time for the school admin. */
      canUndo: boolean;
    } | null;
    canPay?: boolean;
  }[];
  without: number;
  /** Who has the month's salary, what is left, and the latest Pay all that can still be undone. */
  month?: {
    paid: { people: number; amount: number };
    due: { people: number; amount: number };
    batch: { id: string; people: number; amount: number } | null;
  };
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

/** The months a salary is usually given for: this one and the two before. */
const salaryMonths = async () =>
  [0, -1, -2].map(n => {
    const id = shiftMonth(monthOf(todayInIndia()), n);
    return { id, name: monthName(id) };
  });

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
  // While slips are paused the salary is given here, for a month chosen on top.
  get choices() {
    return SALARY_SLIPS.paused ? salaryMonths : undefined;
  },
  action: ({ tab, choice }) => {
    if (SALARY_SLIPS.paused) {
      return {
        label: 'Pay all',
        icon: 'rupee',
        needs: ['payroll.manage'],
        ask: () => askGiveAll(choice ?? monthOf(todayInIndia())),
      };
    }
    if (tab === 'setup') {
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
  async load({ tab, choice }) {
    if (tab === 'setup' || SALARY_SLIPS.paused) {
      const month = choice ?? monthOf(todayInIndia());
      const p = await read<PayPeople>('/payroll/people', {
        show: 'working',
        ...(SALARY_SLIPS.paused ? { month } : {}),
      });
      const state = SALARY_SLIPS.paused ? p.month : undefined;
      const said = [
        state && (state.paid.people || state.due.people)
          ? `${rupees(state.paid.amount)} paid to ${state.paid.people} · ${rupees(state.due.amount)} left for ${state.due.people}`
          : '',
        p.totals && p.without > 0
          ? `${p.without} not set yet, not in the total.`
          : '',
      ].filter(Boolean);
      const together = state?.batch;
      return {
        note: said.join('\n') || undefined,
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
          ...(together
            ? [
                {
                  rows: [
                    {
                      id: 'paid-together',
                      title: `Paid together: ${together.people}`,
                      sub: rupees(together.amount),
                      under: [
                        {
                          label: 'Undo Pay all',
                          icon: 'history' as const,
                          needs: ['payroll.manage'],
                          ask: () =>
                            askUndoSalary(
                              { batch: together.id },
                              'Undo Pay all?',
                              `${together.people} salaries, ${rupees(together.amount)} in all, become unpaid again.`,
                            ),
                        },
                      ],
                    },
                  ],
                },
              ]
            : []),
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
              tag: i.paid
                ? i.paid.left > 0
                  ? `${rupees(i.paid.left)} left`
                  : `Paid ${fullDay(i.paid.on)}`
                : i.salary
                ? rupees(i.salary.gross)
                : 'Not set',
              tone: (i.paid && !(i.paid.left > 0)
                ? 'green'
                : i.salary && !i.paid
                ? 'blue'
                : 'amber') as Tone,
              under: [
                ...(i.canPay && i.salary
                  ? [
                      {
                        label: 'Pay salary',
                        icon: 'rupee' as const,
                        needs: ['payroll.manage'],
                        ask: () =>
                          askGiveSalary(
                            {
                              type: i.type,
                              id: i.id,
                              name: i.name,
                              gross: i.salary!.gross,
                              left: i.paid?.left,
                            },
                            month,
                            monthName(month),
                          ),
                      },
                    ]
                  : []),
                ...(i.paid?.canUndo
                  ? [
                      {
                        label: 'Undo salary',
                        icon: 'history' as const,
                        needs: ['payroll.manage'],
                        ask: () =>
                          askUndoSalary(
                            { id: i.paid!.id },
                            `Undo salary of ${i.name}?`,
                            `${rupees(i.paid!.last)} of ${monthName(month)} becomes unpaid again.`,
                          ),
                      },
                    ]
                  : []),
              ],
              details: i.salary
                ? ([
                    ['Basic', rupees(i.salary.basic)],
                    ['Gross a month', rupees(i.salary.gross)],
                  ] as [string, string][])
                : [],
              actions: [
                {
                  label: i.salary ? 'Change salary' : 'Set salary',
                  icon: 'pencil',
                  needs: ['payroll.manage'],
                  ask: () => askSalary(i),
                },
              ],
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

/** A salary the school has given (no slip): the month, the amount, and when and how it was paid. */
interface GivenSalary {
  id: string;
  number: string;
  month: string;
  amount: number;
  on: string;
  mode: string;
  reference: string | null;
}
const givenRow = (g: GivenSalary): PRow => ({
  id: g.id,
  title: monthName(g.month),
  sub: dot(`Paid ${fullDay(g.on)}`, sentence(g.mode), g.reference),
  tag: rupees(g.amount),
  tone: 'green',
  details: [
    ['Amount', rupees(g.amount)],
    ['Paid on', fullDay(g.on)],
    ['Paid by', dot(sentence(g.mode), g.reference)],
    ['Number', g.number],
  ],
});

export const mySalary: PageDef = {
  title: 'My salary',
  area: 'payroll',
  async load() {
    const r = await read<{ items: Slip[]; given?: GivenSalary[] }>('/payroll/mine');
    return {
      sections: [
        {
          empty: 'Your salary appears here once the school has paid it.',
          rows: [...(r.given ?? []).map(givenRow), ...r.items.map(s => slipRow(s, true))],
        },
      ],
    };
  },
};

// ---- Day book -------------------------------------------------------------------------------------------------------------------------------
interface DayBook {
  totals: {
    fees: number;
    events?: number;
    expenses: number;
    salary: number;
    in: number;
    out: number;
    net: number;
  };
  byMode?: { mode: string; label: string; in: number; out: number }[];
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

/** Who took the fees, what was spent on, month by month and by way of paying: the website's Summary of the same days. */
interface Summary {
  totals: DayBook['totals'];
  collectedBy: { name: string; amount: number }[];
  expensesByHead: { head: string; amount: number; count: number }[];
  byMode: { mode: string; label: string; in: number; out: number }[];
  months: { month: string; in: number; out: number; net: number }[];
}

const totalsOf = (t: DayBook['totals']): NonNullable<PView['stats']> => [
  { value: rupees(t.in), label: 'Money in', tone: 'green' },
  { value: rupees(t.out), label: 'Money out', tone: 'red' },
  {
    value: rupees(t.net),
    label: 'Net',
    tone: t.net < 0 ? 'red' : 'green',
    icon: 'scale',
    pill:
      t.net < 0
        ? { text: 'Overspent', good: false }
        : { text: 'In Balance', good: true },
  },
];
const inOut = (r: { in: number; out: number }) =>
  `In ${rupees(r.in)}, out ${rupees(r.out)}`;
const NOTHING = 'Nothing in these days.';

async function moneySummary(from: string, to: string): Promise<PView> {
  const s = await read<Summary>('/accounts/summary', { from, to });
  return {
    stats: totalsOf(s.totals),
    sections: [
      {
        title: 'Fees taken, by who took them',
        empty: NOTHING,
        rows: s.collectedBy.map(c => ({
          id: `by-${c.name}`,
          title: c.name,
          tag: rupees(c.amount),
          tone: 'green',
        })),
      },
      {
        title: 'Expenses, by head',
        empty: NOTHING,
        rows: s.expensesByHead.map(h => ({
          id: `head-${h.head}`,
          title: h.head,
          sub: plural(h.count, 'bill'),
          tag: rupees(h.amount),
          tone: 'red',
        })),
      },
      {
        title: 'Month by month',
        empty: NOTHING,
        rows: s.months.map(m => ({
          id: `month-${m.month}`,
          title: monthName(m.month),
          sub: inOut(m),
          tag: rupees(m.net),
          tone: m.net < 0 ? 'red' : 'blue',
        })),
      },
      {
        title: 'By how it was paid',
        empty: NOTHING,
        rows: s.byMode.map(m => ({
          id: `mode-${m.mode}`,
          title: m.label,
          sub: inOut(m),
          tag: rupees(m.in - m.out),
          tone: 'sky',
        })),
      },
    ],
  };
}

export const dayBook: PageDef = {
  title: 'Day book',
  area: 'accounts',
  tabs: [
    { key: 'book', label: 'Day book' },
    { key: 'summary', label: 'Summary' },
  ],
  range: { start: 'day', noFuture: true },
  action: ({ from, to }) => ({
    label: 'Download',
    icon: 'download',
    beside: true,
    needs: ['accounts.reports'],
    run: async () =>
      (await downloadDayBook(from, to))
        ? 'Downloading. Find it in your Downloads.'
        : 'Day book opened',
  }),
  async load({ tab, from, to }) {
    if (tab === 'summary') {
      return moneySummary(from, to);
    }
    const b = await read<DayBook>('/accounts/day-book', { from, to });
    return {
      note: `Cash in hand ${rupees(b.cashInHand)}${
        b.truncated
          ? '. Only the first lines are shown: choose fewer days.'
          : ''
      }`,
      stats: totalsOf(b.totals),
      sections: [
        ...(b.byMode?.length
          ? [
              {
                title: 'By how it was paid',
                rows: b.byMode.map(m => ({
                  id: `mode-${m.mode}`,
                  title: m.label,
                  sub: inOut(m),
                })),
              },
            ]
          : []),
        {
          title: b.byMode?.length ? 'Entries' : undefined,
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
