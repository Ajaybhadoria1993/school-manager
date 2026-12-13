/** Changing fees on the phone as on the website (2026-12-12): what each window asks, works out and sends. */
import { authedApi } from '@/core/network/apiClient';
import {
  askBus,
  askClassPlan,
  askCopyFees,
  askDiscount,
  askFee,
  askFullPay,
  askLateFine,
  askOptional,
  askOwnFees,
  askRefund,
  askSections,
  askSettle,
  askStudentPlan,
  type ClassFees,
  type FeeSection,
} from '@/features/accounts/feeAsks';
import { discountSum, equalSplit, monthsOf, planDates } from '@/features/accounts/feeRules';
import type { FeeAccount } from '@/features/accounts/model';
import { feeChanges } from '@/features/accounts/ui/StudentFeesScreen';
import type { Answers, AskSpec } from '@/shared/ui/AskWindow';

jest.mock('@/navigation/routes', () => ({ useRootNavigation: () => ({ navigate: jest.fn() }) }));

const YEAR = { id: 'y1', name: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31', status: 'active' as const };
const line = (over: object) => ({ id: 'l', kind: 'yearly', name: 'Instalment', dueDate: '2026-04-10', amount: 3000, off: 0, net: 3000, paid: 0, due: 3000, status: 'upcoming', ...over });

const account = (over: object = {}): FeeAccount =>
  ({
    student: { id: 'st1', name: 'Riya', classLabel: 'Class 5', status: 'active', guardians: [] },
    year: YEAR,
    type: 'old',
    custom: false,
    today: '2026-12-16',
    optional: [],
    totals: { total: 12000, discount: 0, paid: 3000, due: 9000, dueNow: 3000, late: 0, advance: 0, pending: 0, received: 3000, refunded: 0 },
    lines: [
      line({ id: 'l1', name: 'Instalment 1 of 4', dueDate: '2026-04-10', paid: 3000, due: 0, status: 'paid' }),
      line({ id: 'l2', name: 'Instalment 2 of 4', dueDate: '2026-07-10' }),
      line({ id: 'l3', name: 'Instalment 3 of 4', dueDate: '2026-10-10' }),
      line({ id: 'l4', name: 'Instalment 4 of 4', dueDate: '2027-01-10' }),
    ],
    payments: [],
    discount: null,
    onceOffer: null,
    ...over,
  } as unknown as FeeAccount);

const sent: { method: string; url: string; body: unknown }[] = [];
beforeEach(() => {
  sent.length = 0;
  authedApi.defaults.adapter = async config => {
    sent.push({ method: String(config.method), url: String(config.url), body: config.data ? JSON.parse(String(config.data)) : undefined });
    return { status: 200, statusText: '', headers: {}, config, data: { success: true, data: {} } };
  };
});

const begin = (spec: AskSpec): Answers => ({ text: spec.start ?? {}, lines: spec.startLines ?? [] });
/** Changes a box the way the window does. */
const set = (spec: AskSpec, v: Answers, key: string, value: string): Answers => {
  const next = { ...v, text: { ...v.text, [key]: value } };
  return spec.changed ? spec.changed(key, next) : next;
};
const wrong = (spec: AskSpec, v: Answers) => Object.fromEntries(Object.entries(spec.check?.(v) ?? {}).filter(([, said]) => said));

describe('the sums', () => {
  it('an amount is split in whole rupees, the last takes what is left', () => {
    expect(equalSplit(21001, 4)).toEqual([5250, 5250, 5250, 5251]);
  });
  it('the days of a way of paying are the 10th, never outside the session', () => {
    expect(planDates('quarterly', '2026-04-01', '2027-03-31')).toEqual(['2026-04-10', '2026-07-10', '2026-10-10', '2027-01-10']);
    expect(planDates('monthly', '2026-04-15', '2027-03-31')[0]).toBe('2026-04-15');
    expect(monthsOf('2026-04-01', '2027-03-31')).toHaveLength(12);
  });
  it('a discount falls on the yearly fee and never on what is paid', () => {
    const a = account();
    expect(discountSum(a.lines, { mode: 'percent', value: 10, on: 'left' })).toMatchObject({ left: 9000, off: 900, after: 8100 });
    expect(discountSum(a.lines, { mode: 'percent', value: 10, on: 'total' })).toMatchObject({ whole: 12000, off: 1200 });
    expect(discountSum(a.lines, { mode: 'amount', value: 9500, on: 'total' }).tooMuch).toBe(true);
  });
});

describe('one student', () => {
  it('a discount needs a reason, shows what is left, and can be removed', async () => {
    const spec = askDiscount(account(), 'Sibling');
    let v = begin(spec);
    expect(v.text.reason).toBe('Sibling');
    expect(wrong(spec, v)).toEqual({ value: 'Enter an amount above 0' });
    v = set(spec, v, 'value', '10');
    expect(spec.sums?.(v)).toContainEqual(['Left after discount', '₹8,100']);
    await spec.send(v);
    expect(sent[0]).toMatchObject({ method: 'put', url: '/fees/students/st1/discount', body: { mode: 'percent', value: 10, on: 'left', reason: 'Sibling' } });
    expect(spec.extra).toBeUndefined();
    const given = askDiscount(account({ discount: { mode: 'amount', value: 500, on: 'total', reason: 'Staff child', amount: 500 } }));
    await given.extra!.run();
    expect(sent[1]).toMatchObject({ method: 'delete', url: '/fees/students/st1/discount' });
  });

  it('how it is paid: paid instalments stay, the rest is placed again and must add up', async () => {
    const spec = askStudentPlan(account());
    let v = begin(spec);
    expect(v.text.type).toBe('quarterly');
    expect(v.lines).toHaveLength(3);
    expect(wrong(spec, v)).toEqual({});
    v = set(spec, v, 'type', 'half_yearly');
    expect(v.lines).toEqual([expect.objectContaining({ dueDate: '2026-10-10', amount: '9000' })]);
    v = { ...v, lines: [{ ...v.lines[0], amount: '8000' }] };
    expect(wrong(spec, v).instalments).toContain('The instalments add up to ₹8,000');
    v = { ...v, lines: [{ ...v.lines[0], amount: '9000' }] };
    await spec.send(v);
    expect(sent[0]).toMatchObject({ url: '/fees/students/st1/plan', body: { type: 'half_yearly', instalments: [{ dueDate: '2026-10-10', amount: 9000 }] } });
  });

  it('their own fees: one with money on it is locked, a new one needs a name and an amount', async () => {
    const spec = askOwnFees(account());
    const v = begin(spec);
    expect(v.lines[0].locked).toBe('₹3,000 paid');
    expect(v.lines[1].locked).toBeUndefined();
    const added = { ...v, lines: [...v.lines, { name: '', dueDate: '2026-12-16', amount: '' }] };
    expect(wrong(spec, added)).toEqual({ 'lines.4.name': 'Enter the name of the fee', 'lines.4.amount': 'Enter an amount above 0' });
    await spec.send({ ...v, lines: [...v.lines, { name: 'Lab fee', dueDate: '2026-12-20', amount: '400' }] });
    const body = sent[0].body as { lines: object[] };
    expect(body.lines).toHaveLength(5);
    expect(body.lines[4]).toEqual({ name: 'Lab fee', dueDate: '2026-12-20', amount: 400 });
  });

  it('the bus fee: so much a month for the months ticked, a paid month stays, or off', async () => {
    const spec = askBus(
      account({
        busStop: { route: 'Route 1', stop: 'Mall', fee: 800 },
        lines: [line({ id: 'b', kind: 'bus', name: 'Bus fee: December 2026', paid: 800, due: 0 })],
      }),
    );
    let v = begin(spec);
    expect(v.text.on).toBe('');
    v = set(spec, v, 'on', 'yes');
    expect(v.text['bus.amount']).toBe('800');
    v = set(spec, v, 'bus.months', '2027-01');
    expect(v.text['bus.months']).toBe('2026-12,2027-01');
    await spec.send(v);
    expect(sent[0].body).toEqual({ bus: { way: 'months', amount: 800, months: ['2026-12', '2027-01'] } });
    await spec.send(set(spec, v, 'on', ''));
    expect(sent[1].body).toEqual({ bus: null });
  });

  it('optional fees keep the ones already paid', async () => {
    const spec = askOptional(
      account({
        optional: [
          { itemId: 'o1', name: 'Uniform', amount: 900, chosen: true, locked: true },
          { itemId: 'o2', name: 'Books', amount: 500, chosen: false, locked: false },
        ],
      }),
    );
    await spec.send(set(spec, begin(spec), 'items', 'o2'));
    expect(sent[0].body).toEqual({ itemIds: ['o1', 'o2'] });
  });

  it('the final fee cannot be below what is paid; money given back not above it', () => {
    const settle = askSettle(account());
    expect(wrong(settle, set(settle, begin(settle), 'total', '2000'))).toEqual({ total: 'The total cannot be less than the ₹3,000 already paid', note: 'Say why' });
    const back = askRefund(account(), false);
    const v = set(back, set(back, begin(back), 'amount', '3500'), 'note', 'Caution money');
    expect(wrong(back, v)).toEqual({ amount: 'Only ₹3,000 of the paid money can be given back' });
    // The accountant gives it back today: no day to choose.
    expect(back.fields!(v).map(f => f.key)).not.toContain('paidOn');
  });

  it('a year that is over only takes payments; one who left has the final fee', () => {
    expect(feeChanges(account({ year: { ...YEAR, status: 'closed' } }), false)).toEqual([]);
    const left = feeChanges(account({ student: { id: 'st1', name: 'Riya', status: 'inactive', guardians: [] } }), false).map(c => c.label);
    expect(left).toContain('Set final fees');
    expect(left).toContain('Give money back');
    expect(feeChanges(account(), false).map(c => c.label)).toEqual(['Discount', 'How it is paid', 'Change fees', 'Bus fee', 'Make new student']);
    // 2026-12-13, owner: with no fee yet the button says it adds them; the bus fee alone is not one of them.
    const none = feeChanges(account({ lines: [] }), false).map(c => c.label);
    expect(none).toContain('Add fees');
    expect(none).not.toContain('Change fees');
  });
});

const SECTIONS: FeeSection[] = [
  { id: 'admission', name: 'At admission', kind: 'admission' },
  { id: 'yearly', name: 'Yearly fee', kind: 'yearly' },
  { id: 'plan', name: 'How the yearly fee is paid', kind: 'plan' },
  { id: 'separate', name: 'Separate fees', kind: 'separate' },
];
const klass = (over: object = {}): ClassFees =>
  ({
    id: 'c5',
    name: 'Class 5',
    department: null,
    items: [{ id: 'i1', name: 'Tuition fee', group: 'yearly', amount: 24000, oldAmount: 20000, dueDate: null, optional: false, refundable: false, sectionId: 'yearly' }],
    totals: { yearly: 24000, oldYearly: 20000, newStudent: 24000, existingStudent: 20000 },
    plan: null,
    fullPay: null,
    ...over,
  } as ClassFees);

describe('a class’s fees', () => {
  it('a fee for both kinds of student, or an amount for each', async () => {
    const add = askFee(klass(), YEAR, SECTIONS[1]);
    let v = set(add, set(add, begin(add), 'name', 'Computer fee'), 'amount', '1200');
    await add.send(v);
    expect(sent[0]).toMatchObject({ method: 'post', url: '/fees/structure/c5/items', body: { name: 'Computer fee', group: 'yearly', amount: 1200, oldAmount: 1200, sectionId: 'yearly', dueDate: null } });
    const change = askFee(klass(), YEAR, SECTIONS[1], klass().items[0]);
    v = begin(change);
    expect(v.text.both).toBe('');
    await change.send(set(change, v, 'oldAmount', '21000'));
    expect(sent[1]).toMatchObject({ method: 'put', url: '/fees/structure/c5/items/i1', body: { amount: 24000, oldAmount: 21000 } });
  });

  it('a separate fee needs a day of the session', () => {
    const add = askFee(klass(), YEAR, SECTIONS[3]);
    const v = set(add, set(add, begin(add), 'name', 'Exam fee'), 'amount', '300');
    expect(wrong(add, v)).toEqual({ dueDate: 'Choose the due date' });
    expect(wrong(add, set(add, v, 'dueDate', '2027-05-01'))).toEqual({ dueDate: 'Choose a day in 2026-27' });
  });

  it('the instalments of the class add up to its yearly fee; taking one off makes it Custom', () => {
    const spec = askClassPlan(klass(), YEAR);
    const v = begin(spec);
    expect(v.lines).toHaveLength(12);
    expect(wrong(spec, v)).toEqual({});
    const fewer = spec.changed!('lines', { ...v, lines: v.lines.slice(1) });
    expect(fewer.text.type).toBe('custom');
    expect(wrong(spec, fewer).instalments).toContain('but the yearly fee is ₹24,000');
  });

  it('the discount for paying at once, every yearly fee ticked is kept as every one', async () => {
    const spec = askFullPay(klass(), YEAR);
    const v = set(spec, begin(spec), 'percent', '10');
    expect(v.text.lastDay).toBe('2026-04-30');
    expect(spec.sums?.(v)).toContainEqual(['Yearly fee becomes', '₹21,600']);
    await spec.send(v);
    expect(sent[0].body).toEqual({ percent: 10, lastDay: '2026-04-30', itemIds: [] });
  });

  it('copies to other classes, saying whose fees are replaced', async () => {
    const spec = askCopyFees(klass(), [klass(), klass({ id: 'c6', name: 'Class 6' })]);
    expect(wrong(spec, begin(spec))).toEqual({ toClassIds: 'Choose at least one class' });
    const v = set(spec, begin(spec), 'toClassIds', 'c6');
    expect(spec.sums?.(v)).toEqual([['Their fees are replaced', 'Class 6']]);
    await spec.send(v);
    expect(sent[0]).toMatchObject({ url: '/fees/structure/c5/copy', body: { toClassIds: ['c6'] } });
  });

  it('the late fine is off, or so much a day after some days up to a most', async () => {
    const spec = askLateFine(null);
    await spec.send(begin(spec));
    expect(sent[0].body).toEqual({ lateFine: null });
    let v = set(spec, begin(spec), 'on', 'yes');
    expect(wrong(spec, v)).toEqual({ 'lateFine.amount': 'Enter an amount above 0' });
    v = set(spec, set(spec, v, 'lateFine.amount', '10'), 'lateFine.max', '500');
    await spec.send(v);
    expect(sent[1].body).toEqual({ lateFine: { per: 'day', amount: 10, graceDays: 0, max: 500 } });
  });

  it('sections keep their kind when renamed, and one is added', async () => {
    const spec = askSections(SECTIONS);
    const v = set(spec, begin(spec), 'newName', 'Activities');
    await spec.send(v);
    const { sections } = sent[0].body as { sections: object[] };
    expect(sections[2]).toEqual({ id: 'plan', name: 'How the yearly fee is paid', kind: 'plan' });
    expect(sections[4]).toEqual({ name: 'Activities', kind: 'yearly' });
    expect(wrong(spec, set(spec, v, 'newName', 'yearly FEE'))).toEqual({ newName: 'Two sections have this name' });
  });
});
