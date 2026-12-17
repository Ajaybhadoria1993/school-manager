/**
 * The windows of the accountant's desk on the phone (2026-12-12, owner: "jo web se kar sakte hain wo mobile se bhi kare"): the same boxes, checks
 * and words as the website's dialogs (FrontEnd-React/src/components/accounts), sent to the same routes. The server has the last word.
 */
import { authedApi } from '@/core/network/apiClient';
import { todayInIndia } from '@/core/utils/dates';
import { rupees } from '@/features/pages/format';
import { read } from '@/features/pages/http';
import { nationalNumber } from '@/features/teachers/add/model';
import type { AskLine, AskProblems, AskSpec } from '@/shared/ui/AskWindow';

export interface Vendor {
  id: string;
  name: string;
  mobile: string | null;
  address: string | null;
  gstin: string | null;
  note: string | null;
  active: boolean;
  bills?: number;
  paid?: number;
}

/** Why something is done, asked in one box. */
export const askReason = (spec: {
  title: string;
  note?: string;
  label?: string;
  missing: string;
  save: string;
  keep?: string;
  done: string;
  send: (reason: string) => Promise<unknown>;
  /** The fewest letters the server takes. */
  least?: number;
  /** Ready reasons under the box. */
  picks?: string[];
}): AskSpec => ({
  title: spec.title,
  note: spec.note,
  fields: () => [
    {
      key: 'reason',
      label: spec.label ?? 'Reason',
      kind: 'text',
      long: true,
      max: 200,
      picks: spec.picks,
    },
  ],
  check: v => ({
    reason:
      (v.text.reason ?? '').trim().length < (spec.least ?? 3)
        ? spec.missing
        : undefined,
  }),
  send: v => spec.send(v.text.reason.trim()),
  save: spec.save,
  keep: spec.keep,
  done: spec.done,
});

export const askCancelExpense = (e: { id: string; number: string }): AskSpec =>
  askReason({
    title: `Cancel ${e.number}?`,
    note: 'The expense stays in the list, marked cancelled, and is not counted in the totals.',
    label: 'Why',
    missing: 'Write the reason',
    least: 1,
    save: 'Cancel expense',
    keep: 'Keep it',
    done: 'Expense cancelled',
    send: reason => authedApi.post(`/expenses/${e.id}/cancel`, { reason }),
  });

export const askVendor = (vendor?: Vendor): AskSpec => ({
  title: vendor ? `Change ${vendor.name}` : 'Add vendor',
  start: {
    name: vendor?.name ?? '',
    mobile: vendor?.mobile ?? '',
    gstin: vendor?.gstin ?? '',
    address: vendor?.address ?? '',
    note: vendor?.note ?? '',
  },
  fields: () => [
    { key: 'name', label: 'Name *', kind: 'text', max: 80 },
    { key: 'mobile', label: 'Mobile', kind: 'mobile' },
    { key: 'gstin', label: 'GST number', kind: 'text', max: 15 },
    { key: 'address', label: 'Address', kind: 'text', max: 200 },
    { key: 'note', label: 'Note', kind: 'text', long: true, max: 300 },
  ],
  check: ({ text }) => ({
    name: text.name.trim() ? undefined : "Write the vendor's name",
    mobile:
      text.mobile.trim() && !/^[6-9]\d{9}$/.test(nationalNumber(text.mobile))
        ? 'Enter a 10-digit mobile number'
        : undefined,
    gstin:
      text.gstin.trim() && !/^[0-9A-Za-z]{15}$/.test(text.gstin.trim())
        ? 'Enter the 15-character GST number'
        : undefined,
  }),
  send: ({ text }) => {
    const body = {
      name: text.name.trim(),
      mobile: nationalNumber(text.mobile),
      gstin: text.gstin.trim().toUpperCase(),
      address: text.address.trim(),
      note: text.note.trim(),
    };
    return vendor
      ? authedApi.put(`/expenses/vendors/${vendor.id}`, body)
      : authedApi.post('/expenses/vendors', body);
  },
  done: 'Saved',
});

/** A vendor is never removed: it is not offered any more, or offered again. */
export const askVendorUse = (vendor: Vendor): AskSpec => ({
  title: vendor.active
    ? `Stop using ${vendor.name}?`
    : `Use ${vendor.name} again?`,
  note: vendor.active
    ? 'It is not offered when an expense is written. Its old bills stay.'
    : 'It is offered again when an expense is written.',
  send: () =>
    authedApi.post(
      `/expenses/vendors/${vendor.id}/${
        vendor.active ? 'deactivate' : 'reactivate'
      }`,
      {},
    ),
  save: vendor.active ? 'Stop using' : 'Use again',
  done: vendor.active
    ? `${vendor.name} is not in use now`
    : `${vendor.name} is in use again`,
});

interface SalarySet {
  basic: number;
  allowances: { name: string; amount: number }[];
  deductions: { name: string; kind: 'amount' | 'percent'; value: number }[];
  paidLeaves: number;
}

const twoDecimals = (n: number) =>
  Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;

/** The checks of a list of names and amounts ("allowances.0.name"). */
export function lineProblems(path: string, lines: AskLine[]): AskProblems {
  const out: AskProblems = {};
  lines.forEach((l, i) => {
    if (l.locked) {
      return;
    }
    const n = Number(l.amount);
    if (!l.name.trim()) {
      out[`${path}.${i}.name`] = 'Write the name';
    }
    if (!l.amount.trim() || !(n >= 0)) {
      out[`${path}.${i}.amount`] = 'Enter the amount';
    } else if (!twoDecimals(n)) {
      out[`${path}.${i}.amount`] = 'Use at most 2 decimals';
    }
  });
  return out;
}

// ---- Giving a month's salary (2026-12-13): the website's windows. Nothing is sent until Save; a wrong one is undone within 24 hours. ----

const PAY_MODES = [
  { id: 'cash', label: 'Cash' },
  { id: 'bank_transfer', label: 'Bank transfer' },
  { id: 'upi', label: 'UPI' },
  { id: 'cheque', label: 'Cheque' },
];
const NEEDS_NUMBER = ['cheque', 'bank_transfer'];

function giveSalary(spec: {
  title: string;
  note: string;
  month: string;
  /** One person; without it everyone left is paid (Pay all). */
  person?: { type: string; id: string; gross: number; left?: number };
}): AskSpec {
  const { person, month } = spec;
  const today = todayInIndia();
  // What this month still asks for: the whole salary, or what is left after a part of it.
  const toGive = person?.left ?? person?.gross ?? 0;
  const less = (amount: string) => Number(amount) > 0 && Number(amount) < toGive;
  return {
    title: spec.title,
    note: spec.note,
    start: { amount: person ? String(toGive) : '', paidOn: today, mode: 'cash', rest: 'later' },
    fields: v => [
      ...(person
        ? [{ key: 'amount', label: 'Amount (₹)', kind: 'amount' as const }]
        : []),
      ...(person && less(v.text.amount)
        ? [
            {
              key: 'rest',
              label: `The other ${rupees(Math.round((toGive - Number(v.text.amount)) * 100) / 100)}`,
              kind: 'choice' as const,
              options: [
                { id: 'later', label: 'Pay later' },
                { id: 'none', label: 'Nothing more to pay' },
              ],
            },
          ]
        : []),
      {
        key: 'paidOn',
        label: 'Paid on',
        kind: 'date' as const,
        off: (day: string) => day > today || day < `${month}-01`,
      },
      { key: 'mode', label: 'Paid by', kind: 'choice' as const, options: PAY_MODES },
      ...(v.text.mode === 'cash'
        ? []
        : [
            {
              key: 'reference',
              label: v.text.mode === 'cheque' ? 'Cheque number' : 'Transaction number',
              kind: 'text' as const,
              max: 40,
            },
          ]),
    ],
    check: v => ({
      amount:
        person && !(Number(v.text.amount) > 0)
          ? 'Enter an amount above 0'
          : undefined,
      paidOn: v.text.paidOn ? undefined : 'Choose the day',
      // Each person of a Pay all has their own number, so none is asked for it.
      reference:
        person && NEEDS_NUMBER.includes(v.text.mode) && !(v.text.reference ?? '').trim()
          ? 'Write the cheque or transaction number'
          : undefined,
    }),
    send: v =>
      authedApi.post('/payroll/payments', {
        month,
        paidOn: v.text.paidOn,
        mode: v.text.mode,
        ...(v.text.mode !== 'cash' && (v.text.reference ?? '').trim()
          ? { reference: v.text.reference.trim() }
          : {}),
        ...(person
          ? {
              people: [
                {
                  type: person.type,
                  id: person.id,
                  amount: Number(v.text.amount),
                  ...(less(v.text.amount) && v.text.rest === 'none' ? { final: true } : {}),
                },
              ],
            }
          : {}),
      }),
    done: 'Salary paid',
  };
}

export const askGiveSalary = (
  person: { type: string; id: string; name: string; gross: number; left?: number },
  month: string,
  monthName: string,
): AskSpec =>
  giveSalary({ title: `Pay ${person.name}`, note: monthName, month, person });

/** Pay all: read first, so the window says how many and how much. */
export async function askGiveAll(month: string): Promise<AskSpec> {
  const { month: state } = await read<{
    month?: { due: { people: number; amount: number } };
  }>('/payroll/people', { show: 'working', month });
  const due = state?.due;
  if (!due?.people) {
    throw new Error('Nobody is left to pay for this month');
  }
  return giveSalary({
    title: 'Pay all salaries',
    note: `${due.people} ${due.people === 1 ? 'person' : 'people'} · ${rupees(due.amount)}`,
    month,
  });
}

export const askUndoSalary = (
  target: { id: string } | { batch: string },
  title: string,
  note: string,
): AskSpec => ({
  title,
  note,
  send: () =>
    authedApi.post(
      'batch' in target
        ? `/payroll/payments/batch/${target.batch}/undo`
        : `/payroll/payments/${target.id}/undo`,
      {},
    ),
  save: 'Undo',
  keep: 'Keep it',
  done: 'Salary undone',
});

/** A person's pay: the basic and the allowances. Paid leaves and deductions only shape a slip (paused): what was saved is sent back as it was. */
export async function askSalary(person: {
  type: string;
  id: string;
  name: string;
}): Promise<AskSpec> {
  const url = `/payroll/people/${person.type}/${person.id}`;
  const { salary } = await read<{ salary: SalarySet | null }>(url);
  return {
    title: `Salary of ${person.name}`,
    start: { basic: salary ? String(salary.basic) : '' },
    startLines: (salary?.allowances ?? []).map(a => ({
      name: a.name,
      dueDate: '',
      amount: String(a.amount),
    })),
    fields: () => [
      { key: 'basic', label: 'Basic pay a month (₹)', kind: 'amount' },
    ],
    lines: () => ({
      title: 'Allowances (added to the basic)',
      add: 'Add allowance',
      path: 'allowances',
      name: { label: 'Name', example: 'House rent' },
      amount: 'Amount (₹)',
    }),
    sums: v => [
      [
        'Salary a month',
        rupees(
          (Number(v.text.basic) || 0) +
            v.lines.reduce((t, l) => t + (Number(l.amount) || 0), 0),
        ),
      ],
    ],
    check: v => ({
      basic:
        Number(v.text.basic) > 0
          ? twoDecimals(Number(v.text.basic))
            ? undefined
            : 'Use at most 2 decimals'
          : 'Enter the basic pay',
      ...lineProblems('allowances', v.lines),
    }),
    send: v =>
      authedApi.put(url, {
        basic: Number(v.text.basic),
        allowances: v.lines.map(l => ({
          name: l.name.trim(),
          amount: Number(l.amount),
        })),
        deductions: salary?.deductions ?? [],
        paidLeaves: salary?.paidLeaves ?? 1,
      }),
    save: 'Save salary',
    done: 'Salary saved',
  };
}
