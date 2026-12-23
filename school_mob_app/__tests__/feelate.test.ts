/** The late fee and the "After this payment" list on the phone's Collect fee: the same sums as the website (2026-12-23). */
import {
  daysLate,
  lateChoices,
  lateFeeFor,
  lateFeeText,
  perDayRate,
  shortLast,
  whereMoneyGoes,
  withLateFee,
} from '@/features/accounts/feePay';
import type { FeeAccount } from '@/features/accounts/model';

const line = (over: object) => ({
  id: 'l',
  kind: 'yearly',
  name: 'Instalment',
  dueDate: '2026-04-10',
  amount: 3500,
  off: 0,
  net: 3500,
  paid: 0,
  due: 3500,
  status: 'late',
  ...over,
});
const account = (over: object = {}): FeeAccount =>
  ({
    today: '2026-12-22',
    lateFine: null,
    waivedFines: [],
    totals: { total: 10500, paid: 0, due: 10500, dueNow: 10500, pending: 0 },
    lines: [
      line({ id: 'a', name: 'Instalment 1 of 3', dueDate: '2026-04-10' }),
      line({ id: 'b', name: 'Instalment 2 of 3', dueDate: '2026-07-10' }),
      line({ id: 'c', name: 'Instalment 3 of 3', dueDate: '2026-10-10' }),
    ],
    ...over,
  } as unknown as FeeAccount);

describe('late fee on the phone', () => {
  it('days late never go below 0 and the fee is days times the amount for a day', () => {
    expect(daysLate('2026-12-10', '2026-12-22')).toBe(12);
    expect(daysLate('2026-12-30', '2026-12-22')).toBe(0);
    expect(lateFeeFor(12, 10)).toBe(120);
    expect(lateFeeFor(0, 10)).toBe(0);
  });

  it('starts from the school rule: a month is 30 days, grace days are not counted', () => {
    expect(perDayRate({ lateFine: null })).toBe('');
    expect(
      perDayRate({ lateFine: { per: 'month', amount: 300, graceDays: 0, max: null } }),
    ).toBe('10');
    const a = account({
      lateFine: { per: 'day', amount: 10, graceDays: 5, max: null },
    });
    // 12 days late, 5 of grace: 7 days at 10.
    expect(lateFeeText(a, { ...(a.lines[0] as object), dueDate: '2026-12-10' } as never, '2026-12-22', '10')).toBe('70');
    expect(lateFeeText(a, a.lines[0], '2026-12-22', '')).toBe('');
  });

  it('only a fee still owed, gone by, not let go and not fined already may take one', () => {
    const a = account({
      waivedFines: [{ lineId: 'b' }],
      lines: [
        line({ id: 'a', name: 'One' }),
        line({ id: 'b', name: 'Two' }),
        line({ id: 'c', name: 'Three', dueDate: '2027-01-10', status: 'upcoming' }),
        line({ id: 'd', name: 'Four', due: 0, status: 'paid' }),
        line({ id: 'e', name: 'Five' }),
        line({ id: 'f', kind: 'fine', name: 'Late fine: Five' }),
      ],
    });
    expect(lateChoices(a, '2026-12-22').map(l => l.id)).toEqual(['a']);
  });

  it('the late fee is its own fee right after its instalment, and money goes oldest first', () => {
    const a = account();
    const lines = withLateFee(a.lines, a.lines[0], 120);
    expect(lines.map(l => l.name)).toEqual([
      'Instalment 1 of 3',
      'Late fine: Instalment 1 of 3',
      'Instalment 2 of 3',
      'Instalment 3 of 3',
    ]);
    expect(whereMoneyGoes(lines, 3620)).toEqual([
      { id: 'a', name: 'Instalment 1 of 3', before: 3500, amount: 3500, after: 0 },
      { id: 'late-fee', name: 'Late fine: Instalment 1 of 3', before: 120, amount: 120, after: 0 },
    ]);
  });

  it('asks only when the last fee is short and its day has come', () => {
    const a = account();
    // 7,000 pays 1 and 2; the 3rd (day gone by) owes all: nothing short.
    expect(shortLast(a.lines, 7000, 0)).toBe(0);
    expect(shortLast(a.lines, 9000, 0)).toBe(1500);
    expect(shortLast(a.lines, 10500, 0)).toBe(0);
    const later = account({
      lines: [
        line({ id: 'a' }),
        line({ id: 'c', dueDate: '2027-01-10', status: 'upcoming' }),
      ],
    });
    expect(shortLast(later.lines, 5000, 0)).toBe(0);
  });
});
