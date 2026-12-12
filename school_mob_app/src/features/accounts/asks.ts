/**
 * The windows of the accountant's desk on the phone (2026-12-12, owner: "jo web se kar sakte hain wo mobile se bhi kare"): the same boxes, checks
 * and words as the website's dialogs (FrontEnd-React/src/components/accounts), sent to the same routes. The server has the last word.
 */
import { authedApi } from '@/core/network/apiClient';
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
