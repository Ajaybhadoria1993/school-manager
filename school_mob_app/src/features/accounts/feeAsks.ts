/**
 * The windows that change fees on the phone (2026-12-12): a student's account (discount, their own fees, how they pay, optional and bus fees, the
 * final fee, money given back, a receipt cancelled) and the fee structure of a class. The same boxes, checks and words as the website's dialogs
 * (FrontEnd-React/src/components/fees), sent to the same routes.
 */
import { authedApi } from '@/core/network/apiClient';
import { addDays } from '@/core/utils/dates';
import { shiftMonth } from '@/core/utils/dateRange';
import { fullDay, rupees } from '@/features/pages/format';
import {
  manyOf,
  ticked,
  type Answers,
  type AskField,
  type AskLine,
  type AskProblems,
  type AskSpec,
} from '@/shared/ui/AskWindow';
import { askReason } from './asks';
import {
  BUS_YEAR_NAME,
  busMonthName,
  discountSum,
  equalSplit,
  monthsOf,
  paise,
  PLAN_TYPES,
  planDates,
  shortMonth,
  studentPlan,
  type PlanType,
  type YearDays,
} from './feeRules';
import {
  checkMoney,
  FEE_MODES,
  type FeeAccount,
  type FeePayment,
} from './model';

const twoDecimals = (n: number) =>
  Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;

/** An amount typed, or what is wrong with it. */
const wrongAmount = (text: string): string | undefined => {
  const n = Number(text);
  if (!text.trim() || !(n > 0)) {
    return 'Enter an amount above 0';
  }
  return twoDecimals(n) ? undefined : 'Use at most two decimals (paise)';
};

const line = (p: Partial<AskLine>): AskLine => ({
  name: '',
  dueDate: '',
  amount: '',
  ...p,
});

// ---- one student ----------------------------------------------------------------------------------------------------------------------------

const student = (a: FeeAccount) => `/fees/students/${a.student.id}`;

/** Their own fees go and the class's come back; what is paid stays. */
const classFeesBack = (a: FeeAccount): AskSpec['extra'] =>
  a.custom
    ? {
        label: 'Use class fees',
        run: () => authedApi.delete(`${student(a)}/lines`),
        done: 'Class fees brought back',
      }
    : undefined;

export function askDiscount(a: FeeAccount, reason = ''): AskSpec {
  const now = a.discount;
  const plan = (v: Answers) =>
    discountSum(a.lines, {
      mode: v.text.mode === 'amount' ? 'amount' : 'percent',
      value: Number(v.text.value),
      on: v.text.on === 'total' ? 'total' : 'left',
    });
  // Asked only once something is paid: a percent of the whole yearly fee, or of what is left of it.
  const asksOn = (v: Answers) => v.text.mode === 'percent' && plan(v).paid > 0;
  return {
    title: `Discount: ${a.student.name}`,
    start: {
      mode: now?.mode ?? 'percent',
      value: now ? String(now.value) : '',
      on: now?.on ?? 'left',
      reason: now?.reason ?? reason,
    },
    fields: v => {
      const p = plan(v);
      const fields: AskField[] = [
        {
          key: 'mode',
          label: 'Discount in',
          kind: 'choice',
          options: [
            { id: 'percent', label: 'Percent (%)' },
            { id: 'amount', label: 'Rupees (₹)' },
          ],
        },
        {
          key: 'value',
          label: v.text.mode === 'percent' ? 'Percent off' : 'Amount off (₹)',
          kind: 'amount',
        },
      ];
      if (asksOn(v)) {
        fields.push({
          key: 'on',
          label: 'Discount of',
          kind: 'choice',
          options: [
            { id: 'left', label: `What is left: ${rupees(p.left)}` },
            {
              id: 'total',
              label: `${p.yearly ? 'Whole yearly fee' : 'All fees'}: ${rupees(
                p.whole,
              )}`,
            },
          ],
        });
      }
      return [
        ...fields,
        {
          key: 'reason',
          label: 'Reason',
          kind: 'text',
          example: 'Sibling, staff child...',
        },
      ];
    },
    sums: v => {
      const p = plan(v);
      return [
        ['Left to pay', rupees(p.left)],
        ['Discount', p.off > 0 ? `- ${rupees(p.off)}` : rupees(0)],
        ['Left after discount', rupees(p.after)],
      ];
    },
    check: v => {
      const n = Number(v.text.value);
      const p = plan(v);
      return {
        value:
          wrongAmount(v.text.value) ??
          (v.text.mode === 'percent' && n > 100
            ? 'A percentage cannot be more than 100'
            : p.tooMuch
            ? `Discount cannot be more than the ${rupees(p.left)} still to pay`
            : undefined),
        reason:
          v.text.reason.trim().length < 3
            ? 'Say why the discount is given'
            : undefined,
      };
    },
    send: v =>
      authedApi.put(`${student(a)}/discount`, {
        mode: v.text.mode,
        value: Number(v.text.value),
        on: asksOn(v) ? v.text.on : 'total',
        reason: v.text.reason.trim(),
      }),
    save: 'Save discount',
    done: 'Discount saved',
    extra: now
      ? {
          label: 'Remove discount',
          run: () => authedApi.delete(`${student(a)}/discount`),
          done: 'Discount removed',
        }
      : undefined,
  };
}

/** The student's own list of fees. A fee with money on it is shown, not changed; a late fine and the bus are the software's own. */
export function askOwnFees(a: FeeAccount): AskSpec {
  const total = (v: Answers) =>
    v.lines.reduce((sum, l) => sum + (Number(l.amount) || 0), 0);
  // 2026-12-27 (owner): before Save, how much of the fees the advance pays at once (the server puts it on unpaid fees by itself).
  const own = a.lines.filter(
    l => l.kind !== 'fine' && l.kind !== 'bus' && l.kind !== 'previous',
  );
  const pc = (n: number) => Math.round(n * 100);
  const settled = new Map(own.map(l => [l.id, pc(l.paid + l.off)]));
  const ownBefore = own.reduce((s, l) => s + pc(l.due), 0);
  const advanceSums = (v: Answers): [string, string][] => {
    const after = v.lines.reduce(
      (s, l) =>
        s +
        Math.max(0, pc(Number(l.amount) || 0) - (settled.get(l.id ?? '') ?? 0)),
      0,
    );
    const owing = Math.max(0, pc(a.totals.due) - ownBefore + after);
    const used = Math.min(pc(a.totals.advance), owing);
    if (used <= 0) {
      return [];
    }
    return [
      ['Paid from advance', rupees(used / 100)],
      ['Advance left', rupees((pc(a.totals.advance) - used) / 100)],
      ...(owing > used
        ? [['Still to pay', rupees((owing - used) / 100)] as [string, string]]
        : []),
    ];
  };
  return {
    title: `Fees of ${a.student.name}`,
    startLines: a.lines
      .filter(l => l.kind !== 'fine' && l.kind !== 'bus' && l.kind !== 'previous')
      .map(l =>
        line({
          id: l.id,
          name: l.name,
          dueDate: l.dueDate,
          amount: String(l.amount),
          locked:
            l.paid + l.off > 0
              ? l.paid + l.off >= l.amount
                ? `${rupees(l.amount)} paid`
                : `${rupees(l.paid + l.off)} of ${rupees(l.amount)} paid`
              : undefined,
        }),
      ),
    lines: () => ({
      title: 'Fees',
      add: 'Add fee',
      path: 'lines',
      name: { label: 'Fee name', example: 'Lab fee' },
      dueDate: 'Due date',
      amount: 'Amount (₹)',
      blank: {
        dueDate: a.today > a.year.startDate ? a.today : a.year.startDate,
      },
    }),
    sums: v => [['Total', rupees(total(v))], ...advanceSums(v)],
    check: v => {
      const out: AskProblems = {};
      v.lines.forEach((l, i) => {
        if (l.locked) {
          return;
        }
        if (!l.name.trim()) {
          out[`lines.${i}.name`] = 'Enter the name of the fee';
        }
        if (!l.dueDate) {
          out[`lines.${i}.dueDate`] = 'Choose the due date';
        }
        out[`lines.${i}.amount`] = wrongAmount(l.amount);
      });
      return out;
    },
    send: v =>
      authedApi.put(`${student(a)}/lines`, {
        lines: v.lines.map(l => ({
          id: l.id,
          name: l.name.trim(),
          dueDate: l.dueDate,
          amount: Number(l.amount),
        })),
      }),
    save: 'Save fees',
    done: 'Fees saved',
    extra: classFeesBack(a),
  };
}

/** What both instalment windows check: a day of its own in the session, an amount, and all of them adding up. */
function planProblems(
  lines: AskLine[],
  year: YearDays,
  total: number,
  short: (planned: string) => string,
): AskProblems {
  const out: AskProblems = {};
  const seen = new Set<string>();
  lines.forEach((l, i) => {
    const at = `instalments.${i}`;
    if (!l.dueDate) {
      out[`${at}.dueDate`] = 'Choose the due date';
    } else if (l.dueDate < year.startDate || l.dueDate > year.endDate) {
      out[`${at}.dueDate`] = `Choose a day in ${year.name}`;
    } else if (seen.has(l.dueDate)) {
      out[`${at}.dueDate`] = 'Each instalment needs its own date';
    }
    seen.add(l.dueDate);
    out[`${at}.amount`] = wrongAmount(l.amount);
  });
  const planned = lines.reduce((s, l) => s + paise(Number(l.amount) || 0), 0);
  if (planned !== paise(total)) {
    out.instalments = short(rupees(planned / 100));
  }
  return out;
}

const wayField: AskField = {
  key: 'type',
  label: 'How it is paid',
  kind: 'choice',
  options: PLAN_TYPES,
};
const instalmentLines = (year: YearDays) => ({
  title: 'Instalments',
  add: 'Add instalment',
  path: 'instalments',
  dueDate: 'Due date',
  amount: 'Amount (₹)',
  blank: { dueDate: year.startDate },
});
const rowsToLines = (rows: { dueDate: string; amount: number }[]) =>
  rows.map(r => line({ dueDate: r.dueDate, amount: String(r.amount) }));
const planBody = (v: Answers) => ({
  type: v.text.type,
  instalments: v.lines.map(l => ({
    dueDate: l.dueDate,
    amount: Number(l.amount),
  })),
});
const leftToPlace = (
  v: Answers,
  total: number,
  year: YearDays,
): [string, string][] =>
  // Any time in the session (2026-12-27, owner): one amount, no days to write.
  v.text.type === 'anytime'
    ? [
        ['Yearly fee', rupees(total)],
        ['Paid any time till', fullDay(year.endDate)],
      ]
    : [
        ['Yearly fee to place', rupees(total)],
        [
          'Left to place',
          rupees(
            (paise(total) -
              v.lines.reduce((s, l) => s + paise(Number(l.amount) || 0), 0)) /
              100,
          ),
        ],
      ];

/** Choosing a way fills in its days and equal amounts; adding or taking off an instalment makes it Custom. */
const planChanged =
  (
    rowsOf: (
      type: Exclude<PlanType, 'custom'>,
    ) => { dueDate: string; amount: number }[],
    count: () => number,
  ) =>
  (key: string, v: Answers): Answers => {
    if (key === 'type' && v.text.type !== 'custom') {
      return {
        ...v,
        lines: rowsToLines(rowsOf(v.text.type as Exclude<PlanType, 'custom'>)),
      };
    }
    if (key === 'lines' && v.text.type !== 'custom') {
      const usual = rowsOf(v.text.type as Exclude<PlanType, 'custom'>);
      if (usual.length !== v.lines.length && count() !== v.lines.length) {
        return { ...v, text: { ...v.text, type: 'custom' } };
      }
    }
    return v;
  };

export function askStudentPlan(a: FeeAccount): AskSpec {
  const plan = studentPlan(a.lines, a.year, a.today);
  return {
    title: `How ${a.student.name} pays the yearly fee`,
    note: plan.kept.length
      ? `Paid already, not changed: ${plan.kept
          .map(l => `${l.name} ${rupees(l.amount)}`)
          .join(', ')}.`
      : undefined,
    start: { type: plan.type },
    startLines: rowsToLines(plan.rows),
    fields: () => [wayField],
    lines: v => (v.text.type === 'anytime' ? null : instalmentLines(a.year)),
    changed: planChanged(plan.rowsOf, () => plan.rows.length),
    sums: v => leftToPlace(v, plan.rest, a.year),
    check: v =>
      planProblems(
        v.lines,
        a.year,
        plan.rest,
        planned =>
          `The instalments add up to ${planned}, but ${rupees(
            plan.rest,
          )} of the yearly fee is to be placed`,
      ),
    send: v => authedApi.put(`${student(a)}/plan`, planBody(v)),
    save: 'Save',
    done: 'Instalments saved',
    extra: classFeesBack(a),
  };
}

export const askOptional = (a: FeeAccount): AskSpec => ({
  title: `Optional fees: ${a.student.name}`,
  note: a.optional.some(o => o.locked)
    ? `Paid already, stays: ${a.optional
        .filter(o => o.locked)
        .map(o => o.name)
        .join(', ')}.`
    : undefined,
  start: {
    items: a.optional
      .filter(o => o.chosen && !o.locked)
      .map(o => o.itemId)
      .join(','),
  },
  fields: () => [
    {
      key: 'items',
      label: 'Fees this student takes',
      kind: 'many',
      options: a.optional
        .filter(o => !o.locked)
        .map(o => ({
          id: o.itemId,
          label: `${o.name} ${rupees(o.amount)}`,
        })),
    },
  ],
  send: v =>
    authedApi.put(`${student(a)}/optional`, {
      itemIds: [
        ...a.optional.filter(o => o.locked && o.chosen).map(o => o.itemId),
        ...manyOf(v, 'items'),
      ],
    }),
  done: 'Fees saved',
});

/** Off, so much a month for the months ticked, or one sum for the year. A month already paid stays ticked. */
export function askBus(a: FeeAccount): AskSpec {
  const { bus, busStop, year, today } = a;
  const all = monthsOf(year.startDate, year.endDate);
  const paid = a.lines.filter(l => l.kind === 'bus' && l.paid + l.off > 0);
  const paidMonths = all.filter(m =>
    paid.some(l => l.name === busMonthName(m)),
  );
  const fee = busStop?.fee ?? null;
  const fromNow = all.filter(m => m >= today.slice(0, 7));
  const open = new Set([
    ...(bus?.way === 'months' ? bus.months : fromNow),
    ...paidMonths,
  ]);
  return {
    title: 'Bus fee',
    note:
      [
        busStop?.route,
        busStop?.stop,
        fee !== null ? `${rupees(fee)} a month` : null,
      ]
        .filter(Boolean)
        .join(' · ') || undefined,
    start: {
      on: bus ? 'yes' : '',
      way:
        bus?.way ??
        (paid.some(l => l.name === BUS_YEAR_NAME) ? 'year' : 'months'),
      'bus.amount':
        bus?.way === 'months'
          ? String(bus.amount)
          : fee !== null
          ? String(fee)
          : '',
      yearly:
        bus?.way === 'year'
          ? String(bus.amount)
          : fee !== null
          ? String(fee * all.length)
          : '',
      'bus.months': all.filter(m => open.has(m)).join(','),
      'bus.dueDate':
        bus?.dueDate ??
        (today < year.startDate
          ? year.startDate
          : today > year.endDate
          ? year.endDate
          : today),
    },
    fields: v => {
      const on: AskField = { key: 'on', label: 'Bus fee', kind: 'tick' };
      if (!ticked(v, 'on')) {
        return [on];
      }
      const way: AskField = {
        key: 'way',
        label: 'Paid',
        kind: 'choice',
        options: [
          { id: 'months', label: 'Each month' },
          { id: 'year', label: 'Once for the year' },
        ],
      };
      return v.text.way === 'year'
        ? [
            on,
            way,
            { key: 'yearly', label: 'Fee for the year (₹)', kind: 'amount' },
            { key: 'bus.dueDate', label: 'Due date', kind: 'date' },
          ]
        : [
            on,
            way,
            {
              key: 'bus.amount',
              label: 'Fee for each month (₹)',
              kind: 'amount',
            },
            {
              key: 'bus.months',
              label: 'Months',
              kind: 'many',
              options: all.map(m => ({ id: m, label: shortMonth(m) })),
            },
          ];
    },
    changed: (key, v) =>
      key === 'bus.months'
        ? {
            ...v,
            text: {
              ...v.text,
              'bus.months': all
                .filter(
                  m => manyOf(v, key).includes(m) || paidMonths.includes(m),
                )
                .join(','),
            },
          }
        : v,
    sums: v =>
      ticked(v, 'on') && v.text.way === 'months'
        ? [
            [
              `${manyOf(v, 'bus.months').length} months`,
              rupees(
                (Number(v.text['bus.amount']) || 0) *
                  manyOf(v, 'bus.months').length,
              ),
            ],
          ]
        : [],
    check: v => {
      if (!ticked(v, 'on')) {
        return {};
      }
      return v.text.way === 'year'
        ? {
            yearly: wrongAmount(v.text.yearly),
            'bus.dueDate': v.text['bus.dueDate']
              ? undefined
              : 'Choose the due date',
          }
        : {
            'bus.amount': wrongAmount(v.text['bus.amount']),
            'bus.months': manyOf(v, 'bus.months').length
              ? undefined
              : 'Choose at least one month',
          };
    },
    send: v =>
      authedApi.put(`${student(a)}/bus`, {
        bus: !ticked(v, 'on')
          ? null
          : v.text.way === 'year'
          ? {
              way: 'year',
              amount: Number(v.text.yearly),
              dueDate: v.text['bus.dueDate'],
            }
          : {
              way: 'months',
              amount: Number(v.text['bus.amount']),
              months: manyOf(v, 'bus.months'),
            },
      }),
    done: 'Bus fee saved',
  };
}

/** New and old students may pay different fees (docs/fees.md). */
export function askType(a: FeeAccount): AskSpec {
  const next = a.type === 'new' ? 'old' : 'new';
  return {
    title: `Make ${a.student.name} ${
      next === 'new' ? 'a new' : 'an old'
    } student?`,
    note: `They are ${
      a.type === 'new' ? 'a new' : 'an old'
    } student now. New and old students may pay different fees.`,
    send: () =>
      authedApi.put('/fees/students/type', {
        studentIds: [a.student.id],
        type: next,
      }),
    save: `Make ${next}`,
    done:
      next === 'new' ? 'Marked as a new student' : 'Marked as an old student',
  };
}

/** Why a receipt is cancelled, one tap each; the website offers the same. */
const RECEIPT_REASONS = [
  'Wrong amount',
  'Wrong student',
  'Made twice',
  'Money not received',
];

export const askCancelReceipt = (a: FeeAccount, p: FeePayment): AskSpec =>
  askReason({
    title: `Cancel receipt ${p.number}?`,
    note: `${rupees(
      p.amount,
    )} becomes due again. The receipt stays, marked cancelled.`,
    missing: 'Say why it is cancelled',
    picks: RECEIPT_REASONS,
    save: 'Cancel receipt',
    keep: 'Keep it',
    done: 'Receipt cancelled',
    send: reason =>
      authedApi.post(`${student(a)}/payments/${p.id}/cancel`, { reason }),
  });

export const askCancelRefund = (
  a: FeeAccount,
  r: { id: string; amount: number },
): AskSpec =>
  askReason({
    title: `Cancel the return of ${rupees(r.amount)}?`,
    missing: 'Say why it is cancelled',
    save: 'Cancel return',
    keep: 'Keep it',
    done: 'Cancelled',
    send: reason =>
      authedApi.post(`${student(a)}/refunds/${r.id}/cancel`, { reason }),
  });

/** The final fee of a student who left: what is paid stays and the rest is due. */
export const askSettle = (a: FeeAccount): AskSpec => ({
  title: `Final fees: ${a.student.name}`,
  start: { total: String(a.totals.total), note: '' },
  fields: () => [
    { key: 'total', label: 'Total fee to take (₹)', kind: 'amount' },
    { key: 'note', label: 'Note', kind: 'text', example: 'Left in July' },
  ],
  sums: v => [
    ['Already paid', rupees(a.totals.paid)],
    [
      'Still to pay',
      rupees(
        Math.max(0, paise(Number(v.text.total) || 0) - paise(a.totals.paid)) /
          100,
      ),
    ],
  ],
  check: ({ text }) => ({
    total:
      text.total.trim() === '' || !(Number(text.total) >= 0)
        ? 'Enter the total fee'
        : Number(text.total) < a.totals.paid
        ? `The total cannot be less than the ${rupees(
            a.totals.paid,
          )} already paid`
        : undefined,
    note: text.note.trim().length < 3 ? 'Say why' : undefined,
  }),
  send: ({ text }) =>
    authedApi.post(`${student(a)}/settle`, {
      total: Number(text.total),
      note: text.note.trim(),
      yearId: a.year.id,
    }),
  save: 'Save final fees',
  done: 'Final fees saved',
});

/** Money given back (caution money, an advance). Only the school admin and the principal write an earlier day than today. */
export function askRefund(a: FeeAccount, anyDay: boolean): AskSpec {
  const free =
    (paise(a.totals.received ?? 0) - paise(a.totals.refunded ?? 0)) / 100;
  return {
    title: `Give money back: ${a.student.name}`,
    start: {
      amount: '',
      paidOn: a.today,
      mode: 'cash',
      reference: '',
      note: '',
    },
    fields: v => [
      { key: 'amount', label: 'Amount (₹)', kind: 'amount' },
      ...(anyDay
        ? [{ key: 'paidOn', label: 'Day', kind: 'date' } as AskField]
        : []),
      { key: 'mode', label: 'Paid by', kind: 'choice', options: FEE_MODES },
      ...(v.text.mode === 'cash'
        ? []
        : [
            {
              key: 'reference',
              label:
                v.text.mode === 'cheque'
                  ? 'Cheque number'
                  : v.text.mode === 'dd'
                  ? 'Demand draft number'
                  : 'Transaction number',
              kind: 'text',
              max: 60,
            } as AskField,
          ]),
      {
        key: 'note',
        label: 'What is given back',
        kind: 'text',
        example: 'Caution money',
      },
    ],
    check: ({ text }) => {
      const p = checkMoney(
        {
          amount: text.amount,
          day: text.paidOn,
          mode: text.mode,
          reference: text.reference,
        },
        a.today,
      );
      return {
        amount:
          p.amount ??
          (Number(text.amount) > free
            ? `Only ${rupees(free)} of the paid money can be given back`
            : undefined),
        paidOn: p.day,
        mode: p.mode,
        reference: p.reference,
        note:
          text.note.trim().length < 3 ? 'Say what is given back' : undefined,
      };
    },
    send: ({ text }) =>
      authedApi.post(`${student(a)}/refunds`, {
        amount: Number(text.amount),
        paidOn: text.paidOn,
        mode: text.mode,
        reference: text.mode === 'cash' ? null : text.reference.trim() || null,
        note: text.note.trim(),
        yearId: a.year.id,
      }),
    done: 'Saved',
  };
}

// ---- the fee structure ----------------------------------------------------------------------------------------------------------------------

export type FeeGroup = 'yearly' | 'separate' | 'admission';
export type StudentType = 'new' | 'old';

export interface FeeItem {
  id: string;
  name: string;
  group: FeeGroup;
  amount: number;
  oldAmount: number;
  dueDate: string | null;
  optional: boolean;
  refundable: boolean;
  sectionId: string;
}
export interface FeeSection {
  id: string;
  name: string;
  kind: FeeGroup | 'plan';
}
export interface ClassFees {
  id: string;
  name: string;
  department: string | null;
  items: FeeItem[];
  totals: {
    yearly: number;
    oldYearly: number;
    newStudent: number;
    existingStudent: number;
  };
  plan: {
    type: PlanType;
    instalments: { dueDate: string; amount: number; oldAmount: number }[];
    total: number;
    matches: boolean;
  } | null;
  fullPay: {
    percent: number;
    lastDay: string;
    itemIds: string[];
    itemNames: string[];
  } | null;
}
export interface FeeStructure {
  year: YearDays | null;
  sections: FeeSection[];
  classes: ClassFees[];
  reminder: { beforeDays: number | null; everyDays: number | null };
  lateFine: {
    per: 'day' | 'month' | 'year';
    amount: number;
    graceDays: number;
    max: number | null;
  } | null;
}

export const amountFor = (
  f: { amount: number; oldAmount: number },
  who: StudentType,
) => (who === 'old' ? f.oldAmount : f.amount);

const classUrl = (c: ClassFees) => `/fees/structure/${c.id}`;

/** Add a fee to a section of a class, or change one: for both kinds of student, or an amount of its own for each. */
export function askFee(
  klass: ClassFees,
  year: YearDays,
  section: FeeSection,
  item?: FeeItem,
): AskSpec {
  const group = item?.group ?? (section.kind as FeeGroup);
  const separate = group === 'separate';
  const same = (v: Answers) => ticked(v, 'both');
  return {
    title: item
      ? `Change ${item.name} (${klass.name})`
      : `Add to ${section.name} (${klass.name})`,
    start: {
      name: item?.name ?? '',
      amount: item ? String(item.amount) : '',
      both: (item ? item.amount === item.oldAmount : group !== 'admission')
        ? 'yes'
        : '',
      oldAmount: item ? String(item.oldAmount) : '',
      dueDate: item?.dueDate ?? '',
      optional: item?.optional ? 'yes' : '',
      refundable: item?.refundable ? 'yes' : '',
    },
    fields: v => [
      { key: 'name', label: 'Name of the fee', kind: 'text', max: 60 },
      {
        key: 'amount',
        label: same(v)
          ? group === 'yearly'
            ? 'Amount for the year (₹)'
            : 'Amount (₹)'
          : 'New student pays (₹)',
        kind: 'amount',
      },
      { key: 'both', label: 'Old students pay the same', kind: 'tick' },
      ...(same(v)
        ? []
        : [
            {
              key: 'oldAmount',
              label: 'Old student pays (₹)',
              kind: 'amount',
            } as AskField,
          ]),
      ...(separate
        ? [
            { key: 'dueDate', label: 'Due date', kind: 'date' } as AskField,
            {
              key: 'optional',
              label: 'Only for students who want it',
              kind: 'tick',
            } as AskField,
          ]
        : []),
      ...(group === 'admission'
        ? [
            {
              key: 'refundable',
              label: 'Given back when the child leaves',
              kind: 'tick',
            } as AskField,
          ]
        : []),
    ],
    check: v => {
      const n = Number(v.text.amount) || 0;
      const o = same(v) ? n : Number(v.text.oldAmount) || 0;
      const day = v.text.dueDate;
      return {
        name: v.text.name.trim() ? undefined : 'Enter the name of the fee',
        amount:
          !(n > 0 || o > 0) || n < 0
            ? 'Enter an amount above 0'
            : twoDecimals(n)
            ? undefined
            : 'Use at most two decimals (paise)',
        oldAmount: twoDecimals(o)
          ? undefined
          : 'Use at most two decimals (paise)',
        dueDate: !separate
          ? undefined
          : !day
          ? 'Choose the due date'
          : day < year.startDate || day > year.endDate
          ? `Choose a day in ${year.name}`
          : undefined,
      };
    },
    send: v => {
      const amount = Number(v.text.amount) || 0;
      const body = {
        name: v.text.name.trim(),
        group,
        amount,
        oldAmount: same(v) ? amount : Number(v.text.oldAmount) || 0,
        dueDate: separate ? v.text.dueDate : null,
        optional: separate && ticked(v, 'optional'),
        refundable: group === 'admission' && ticked(v, 'refundable'),
        sectionId: item?.sectionId ?? section.id,
      };
      return item
        ? authedApi.put(`${classUrl(klass)}/items/${item.id}`, body)
        : authedApi.post(`${classUrl(klass)}/items`, body);
    },
    done: item ? 'Fee saved' : 'Fee added',
  };
}

export const askRemoveFee = (klass: ClassFees, item: FeeItem): AskSpec => ({
  title: `Remove ${item.name} from ${klass.name}?`,
  note: 'Other classes keep it.',
  send: () => authedApi.delete(`${classUrl(klass)}/items/${item.id}`),
  save: 'Remove',
  done: 'Fee removed',
});

export function askClassPlan(klass: ClassFees, year: YearDays): AskSpec {
  const total = klass.totals.yearly || klass.totals.oldYearly;
  const rowsOf = (type: Exclude<PlanType, 'custom'>) => {
    const dates = planDates(type, year.startDate, year.endDate);
    const amounts = equalSplit(total, dates.length);
    return dates.map((dueDate, i) => ({ dueDate, amount: amounts[i] }));
  };
  const now = klass.plan;
  const first = now ? now.instalments : rowsOf('monthly');
  return {
    title: `How the yearly fee is paid (${klass.name})`,
    start: { type: now?.type ?? 'monthly' },
    startLines: rowsToLines(first),
    fields: () => [wayField],
    lines: v => (v.text.type === 'anytime' ? null : instalmentLines(year)),
    changed: planChanged(rowsOf, () => first.length),
    sums: v => leftToPlace(v, total, year),
    check: v =>
      planProblems(
        v.lines,
        year,
        total,
        planned =>
          `The instalments add up to ${planned}, but the yearly fee is ${rupees(
            total,
          )}`,
      ),
    send: v => authedApi.put(`${classUrl(klass)}/plan`, planBody(v)),
    done: 'Instalments saved',
  };
}

/** The discount for a family that pays the whole yearly fee at once, by a day. */
export function askFullPay(klass: ClassFees, year: YearDays): AskSpec {
  const yearly = klass.items.filter(i => i.group === 'yearly');
  const now = klass.fullPay;
  const off = (v: Answers) =>
    Math.round(
      (yearly
        .filter(i => manyOf(v, 'itemIds').includes(i.id))
        .reduce((s, i) => s + i.amount, 0) *
        (Number(v.text.percent) || 0)) /
        100,
    );
  return {
    title: `Discount for paying at once (${klass.name})`,
    start: {
      percent: now ? String(now.percent) : '',
      lastDay:
        now?.lastDay ??
        addDays(`${shiftMonth(year.startDate.slice(0, 7), 1)}-01`, -1),
      itemIds: (now?.itemIds.length ? now.itemIds : yearly.map(i => i.id)).join(
        ',',
      ),
    },
    fields: () => [
      { key: 'percent', label: 'Percent off', kind: 'amount' },
      { key: 'lastDay', label: 'Last day', kind: 'date' },
      {
        key: 'itemIds',
        label: 'Fees it takes off',
        kind: 'many',
        options: yearly.map(i => ({ id: i.id, label: i.name })),
      },
    ],
    sums: v => [
      ['Discount', rupees(off(v))],
      ['Yearly fee becomes', rupees(klass.totals.yearly - off(v))],
    ],
    check: v => {
      const n = Number(v.text.percent);
      const day = v.text.lastDay;
      return {
        percent: !(n > 0)
          ? 'Enter a percentage above 0'
          : n > 100
          ? 'A percentage cannot be more than 100'
          : twoDecimals(n)
          ? undefined
          : 'Use at most two decimals',
        lastDay: !day
          ? 'Choose the last day'
          : day < year.startDate || day > year.endDate
          ? `Choose a day in ${year.name}`
          : undefined,
        itemIds: manyOf(v, 'itemIds').length
          ? undefined
          : 'Choose the fees it takes off',
      };
    },
    send: v => {
      const ids = manyOf(v, 'itemIds');
      // Every fee ticked is kept as "every yearly fee", so one added later is discounted too.
      return authedApi.put(`${classUrl(klass)}/full-pay`, {
        percent: Number(v.text.percent),
        lastDay: v.text.lastDay,
        itemIds: yearly.every(i => ids.includes(i.id)) ? [] : ids,
      });
    },
    save: 'Save discount',
    done: 'Discount saved',
    extra: now
      ? {
          label: 'Remove discount',
          run: () => authedApi.delete(`${classUrl(klass)}/full-pay`),
          done: 'Discount removed',
        }
      : undefined,
  };
}

/** A class with fees is copied to others; one without takes another class's. */
export function askCopyFees(klass: ClassFees, classes: ClassFees[]): AskSpec {
  const others = classes.filter(c => c.id !== klass.id);
  const names = (ids: string[]) =>
    others
      .filter(c => ids.includes(c.id) && c.items.length > 0)
      .map(c => c.name)
      .join(', ');
  if (klass.items.length === 0) {
    return {
      title: `Copy fees to ${klass.name}`,
      start: { from: '' },
      fields: () => [
        {
          key: 'from',
          label: 'Copy from',
          kind: 'choice',
          options: others
            .filter(c => c.items.length > 0)
            .map(c => ({ id: c.id, label: c.name })),
        },
      ],
      check: v => ({
        from: v.text.from ? undefined : 'Choose the class to copy from',
      }),
      send: v =>
        authedApi.post(`/fees/structure/${v.text.from}/copy`, {
          toClassIds: [klass.id],
        }),
      save: 'Copy',
      done: 'Fees copied',
    };
  }
  return {
    title: `Copy the fees of ${klass.name}`,
    start: { toClassIds: '' },
    fields: () => [
      {
        key: 'toClassIds',
        label: 'To these classes',
        kind: 'many',
        options: others.map(c => ({ id: c.id, label: c.name })),
      },
    ],
    sums: v =>
      names(manyOf(v, 'toClassIds'))
        ? [['Their fees are replaced', names(manyOf(v, 'toClassIds'))]]
        : [],
    check: v => ({
      toClassIds: manyOf(v, 'toClassIds').length
        ? undefined
        : 'Choose at least one class',
    }),
    send: v =>
      authedApi.post(`${classUrl(klass)}/copy`, {
        toClassIds: manyOf(v, 'toClassIds'),
      }),
    save: 'Copy',
    done: 'Fees copied',
  };
}

export const askLateFine = (now: FeeStructure['lateFine']): AskSpec => ({
  title: 'Late fine',
  start: {
    on: now ? 'yes' : '',
    per: now?.per ?? 'day',
    'lateFine.amount': now ? String(now.amount) : '',
    'lateFine.graceDays': String(now?.graceDays ?? 0),
    'lateFine.max': now?.max != null ? String(now.max) : '',
  },
  fields: v => [
    { key: 'on', label: 'Late fine', kind: 'tick' },
    ...(ticked(v, 'on')
      ? ([
          {
            key: 'per',
            label: 'Counted',
            kind: 'choice',
            options: [
              { id: 'day', label: 'Each day' },
              { id: 'month', label: 'Each month' },
              { id: 'year', label: 'Each year' },
            ],
          },
          {
            key: 'lateFine.amount',
            label: `Fine for each ${v.text.per} late (₹)`,
            kind: 'amount',
          },
          {
            key: 'lateFine.graceDays',
            label: 'Days allowed after the due date',
            kind: 'number',
          },
          {
            key: 'lateFine.max',
            label: 'The most for one fee (₹), empty for no limit',
            kind: 'amount',
          },
        ] as AskField[])
      : []),
  ],
  check: ({ text }) => {
    if (text.on !== 'yes') {
      return {};
    }
    const g = Number(text['lateFine.graceDays'] || 0);
    return {
      'lateFine.amount': wrongAmount(text['lateFine.amount']),
      'lateFine.max': text['lateFine.max'].trim()
        ? wrongAmount(text['lateFine.max'])
        : undefined,
      'lateFine.graceDays':
        Number.isInteger(g) && g >= 0 && g <= 365
          ? undefined
          : 'Enter 0 to 365 days',
    };
  },
  send: ({ text }) =>
    authedApi.put('/fees/late-fine', {
      lateFine:
        text.on === 'yes'
          ? {
              per: text.per,
              amount: Number(text['lateFine.amount']),
              graceDays: Number(text['lateFine.graceDays'] || 0),
              max: text['lateFine.max'].trim()
                ? Number(text['lateFine.max'])
                : null,
            }
          : null,
    }),
  done: 'Late fine saved',
});

export function askReminder(now: FeeStructure['reminder']): AskSpec {
  const bad = (text: string) =>
    /^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= 30
      ? undefined
      : 'Enter 1 to 30 days';
  return {
    title: 'Fee reminder',
    start: {
      before: now.beforeDays !== null ? 'yes' : '',
      beforeDays: String(now.beforeDays ?? 5),
      after: now.everyDays !== null ? 'yes' : '',
      everyDays: String(now.everyDays ?? 7),
    },
    fields: v => [
      { key: 'before', label: 'Remind before the due date', kind: 'tick' },
      ...(ticked(v, 'before')
        ? [
            {
              key: 'beforeDays',
              label: 'Days before',
              kind: 'number',
            } as AskField,
          ]
        : []),
      { key: 'after', label: 'Remind again until it is paid', kind: 'tick' },
      ...(ticked(v, 'after')
        ? [
            {
              key: 'everyDays',
              label: 'Every how many days',
              kind: 'number',
            } as AskField,
          ]
        : []),
    ],
    check: v => ({
      beforeDays: ticked(v, 'before') ? bad(v.text.beforeDays) : undefined,
      everyDays: ticked(v, 'after') ? bad(v.text.everyDays) : undefined,
    }),
    send: v =>
      authedApi.put('/fees/reminder', {
        beforeDays: ticked(v, 'before') ? Number(v.text.beforeDays) : null,
        everyDays: ticked(v, 'after') ? Number(v.text.everyDays) : null,
      }),
    done: 'Reminder saved',
  };
}

/** The sections of the fee page: renamed, moved, removed (one that holds fees is refused by the server), or a new one of a kind. */
export function askSections(sections: FeeSection[]): AskSpec {
  const kinds = [
    { id: 'yearly', label: 'Yearly fee' },
    { id: 'separate', label: 'Separate fees' },
    { id: 'admission', label: 'At admission' },
  ];
  const kindOf = new Map(sections.map(s => [s.id, s.kind]));
  const added = (v: Answers) => v.text.newName.trim();
  return {
    title: 'Edit sections',
    startLines: sections.map(s => line({ id: s.id, name: s.name })),
    start: { newName: '', newKind: 'yearly' },
    fields: v => [
      { key: 'newName', label: 'Add a section', kind: 'text', max: 40 },
      ...(added(v)
        ? [
            {
              key: 'newKind',
              label: 'Its fees are',
              kind: 'choice',
              options: kinds,
            } as AskField,
          ]
        : []),
    ],
    lines: () => ({
      title: 'Sections',
      path: 'sections',
      name: { label: 'Name' },
      move: true,
      remove: true,
    }),
    check: v => {
      const out: AskProblems = {};
      const seen = new Set<string>();
      const same = 'Two sections have this name';
      v.lines.forEach((l, i) => {
        const name = l.name.trim().toLowerCase();
        out[`sections.${i}.name`] = !name
          ? 'Enter the name of the section'
          : seen.has(name)
          ? same
          : undefined;
        seen.add(name);
      });
      if (added(v) && seen.has(added(v).toLowerCase())) {
        out.newName = same;
      }
      return out;
    },
    send: v =>
      authedApi.put('/fees/sections', {
        sections: [
          ...v.lines.map(l => ({
            id: l.id,
            name: l.name.trim(),
            kind: kindOf.get(l.id ?? ''),
          })),
          ...(added(v) ? [{ name: added(v), kind: v.text.newKind }] : []),
        ],
      }),
    done: 'Sections saved',
  };
}

/** "10 Apr 2026: ₹5,000". */
export const instalmentWords = (
  i: { dueDate: string; amount: number; oldAmount: number },
  who: StudentType,
): [string, string] => [fullDay(i.dueDate), rupees(amountFor(i, who))];
