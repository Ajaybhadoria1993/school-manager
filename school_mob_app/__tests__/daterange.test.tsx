/** The date filter of the app (2026-12-12): ‹ day ›, This Week, This Month, This Year, Custom with a calendar. */
import React, { useState } from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import {
  daysLabel,
  monthCells,
  periodLabel,
  periodOf,
  pickedPeriod,
  quickDays,
  stepPeriod,
  workingDayTag,
  workingDaysText,
  upTo,
  type Period,
} from '@/core/utils/dateRange';
import { DateFilter } from '@/shared/ui/DateFilter';
import { DayStepper } from '@/shared/ui/DayStepper';
import { DateField } from '@/shared/ui/forms';

const TODAY = '2026-12-16'; // a Wednesday

describe('the days of a filter', () => {
  it('a week is Monday to Sunday, a month is whole, a year is April to March', () => {
    expect(periodOf('day', TODAY)).toMatchObject({ from: TODAY, to: TODAY });
    expect(periodOf('week', TODAY)).toMatchObject({ from: '2026-12-14', to: '2026-12-20' });
    expect(periodOf('week', '2026-12-20')).toMatchObject({ from: '2026-12-14', to: '2026-12-20' });
    expect(periodOf('month', '2028-02-05')).toMatchObject({ from: '2028-02-01', to: '2028-02-29' });
    expect(periodOf('year', TODAY)).toMatchObject({ from: '2026-04-01', to: '2027-03-31' });
    expect(periodOf('year', '2027-03-31')).toMatchObject({ from: '2026-04-01', to: '2027-03-31' });
  });

  it('the arrows move by the same length, over the end of a month and a year', () => {
    expect(stepPeriod(periodOf('day', '2027-01-01'), -1).from).toBe('2026-12-31');
    expect(stepPeriod(periodOf('week', TODAY), 1)).toMatchObject({ from: '2026-12-21', to: '2026-12-27' });
    expect(stepPeriod(periodOf('month', '2027-01-31'), -1)).toMatchObject({ from: '2026-12-01', to: '2026-12-31' });
    expect(stepPeriod(periodOf('month', '2027-01-31'), 1)).toMatchObject({ from: '2027-02-01', to: '2027-02-28' });
    expect(stepPeriod(periodOf('year', TODAY), -1)).toMatchObject({ from: '2025-04-01', to: '2026-03-31' });
    expect(stepPeriod(pickedPeriod({ from: '2026-12-03', to: '2026-12-05' }), 1)).toMatchObject({ kind: 'custom', from: '2026-12-06', to: '2026-12-08' });
  });

  it('says its days in words', () => {
    expect(periodLabel(periodOf('day', TODAY), TODAY)).toBe('Today, 16 Dec');
    expect(periodLabel(periodOf('day', '2026-12-15'), TODAY)).toBe('Yesterday, 15 Dec');
    expect(periodLabel(periodOf('day', TODAY), '2026-12-12')).toBe('Wed, 16 Dec');
    expect(periodLabel(periodOf('week', TODAY), TODAY)).toBe('14 – 20 Dec');
    expect(periodLabel(periodOf('month', TODAY), TODAY)).toBe('December 2026');
    expect(periodLabel(periodOf('year', TODAY), TODAY)).toBe('2026-27');
    expect(daysLabel({ from: '2026-12-28', to: '2027-01-03' })).toBe('28 Dec 2026 – 3 Jan 2027');
  });

  it('one day picked is a day to step from; days after today are not asked for', () => {
    expect(pickedPeriod({ from: TODAY, to: TODAY }).kind).toBe('day');
    expect(upTo(periodOf('month', TODAY), TODAY)).toEqual({ from: '2026-12-01', to: TODAY });
  });

  it('the calendar starts on Monday and holds every day once', () => {
    const cells = monthCells('2026-12'); // 1 December 2026 is a Tuesday
    expect(cells[0]).toBeNull();
    expect(cells[1]).toBe('2026-12-01');
    expect(cells.filter(Boolean)).toHaveLength(31);
    expect(cells.length % 7).toBe(0);
  });

  it('offers last week, last month and last year beside the calendar', () => {
    const of = (label: string) => quickDays(TODAY).find(q => q.label === label)?.days;
    expect(of('Yesterday')).toEqual({ from: '2026-12-15', to: '2026-12-15' });
    expect(of('Last month')).toMatchObject({ from: '2026-11-01', to: '2026-11-30' });
    expect(of('Last 3 months')).toMatchObject({ from: '2026-10-01', to: TODAY });
  });
});

let tree: ReactTestRenderer.ReactTestRenderer;
const show = async (ui: React.ReactElement) => {
  await act(async () => {
    tree = ReactTestRenderer.create(ui);
  });
};
afterEach(async () => {
  await act(async () => tree?.unmount());
});
const find = (label: string) =>
  tree.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function').at(-1);
const press = async (label: string) => {
  const node = find(label);
  expect(node).toBeDefined();
  await act(async () => node?.props.onPress());
};
const words = () => tree.root.findAllByType(Text).map(n => [n.props.children].flat().join('')).join('\n');

function Filter({ noFuture, all }: { noFuture?: boolean; all?: boolean }) {
  const [p, setP] = useState<Period | null>(all ? null : periodOf('day', TODAY));
  return (
    <>
      <DateFilter value={p} today={TODAY} noFuture={noFuture} onChange={setP} onAll={all ? () => setP(null) : undefined} />
      <Text>{p ? `${p.from}..${p.to}` : 'every day'}</Text>
    </>
  );
}

describe('DateFilter', () => {
  it('shows the day with arrows, then This Week, This Month, This Year and Custom', async () => {
    await show(<Filter />);
    for (const label of ['Previous day', 'Today, 16 Dec', 'Next day', 'This Week', 'This Month', 'This Year', 'Custom: calendar']) {
      expect(find(label)).toBeDefined();
    }
    await press('Previous day');
    expect(words()).toContain('2026-12-15..2026-12-15');
  });

  it('a week, a month and a year have arrows of their own; Today brings today back', async () => {
    await show(<Filter />);
    await press('This Week');
    await press('Previous week');
    expect(words()).toContain('2026-12-07..2026-12-13');
    await press('This Month');
    await press('Next month');
    expect(words()).toContain('2027-01-01..2027-01-31');
    await press('This Year');
    expect(words()).toContain('2026-04-01..2027-03-31');
    await press('Today');
    expect(words()).toContain('2026-12-16..2026-12-16');
  });

  it('cannot go past today where days to come have nothing to show', async () => {
    await show(<Filter noFuture />);
    expect(find('Next day')?.props.disabled).toBe(true);
    await press('Previous day');
    expect(find('Next day')?.props.disabled).toBe(false);
  });

  it('Custom opens the calendar: an earlier month, the first day, the last day, Show', async () => {
    await show(<Filter noFuture />);
    await press('Custom: calendar');
    expect(words()).toContain('December 2026');
    expect(find('17 Dec 2026')?.props.disabled).toBe(true);
    await press('Previous month');
    await press('3 Nov 2026');
    expect(words()).toContain('tap the last day');
    await press('9 Nov 2026');
    await press('Show 3 – 9 Nov');
    expect(words()).toContain('2026-11-03..2026-11-09');
    expect(find('Custom: 3 – 9 Nov')).toBeDefined();
    await press('Previous days');
    expect(words()).toContain('2026-10-27..2026-11-02');
  });

  it('one tap and Show is that one day; a quick choice needs no tap', async () => {
    await show(<Filter noFuture />);
    await press('Custom: calendar');
    await press('5 Dec 2026');
    await press('Show 5 Dec');
    expect(words()).toContain('2026-12-05..2026-12-05');
    await press('Custom: calendar');
    await press('Last month');
    expect(words()).toContain('2026-11-01..2026-11-30');
  });

  it('a list that is not about some days starts with All and goes back to it', async () => {
    await show(<Filter all />);
    expect(words()).toContain('every day');
    await press('This Month');
    expect(words()).toContain('2026-12-01..2026-12-31');
    await press('All days');
    expect(words()).toContain('every day');
  });
});

describe('one day', () => {
  it('a tap on the day opens the calendar; Today goes back', async () => {
    const change = jest.fn();
    await show(<DayStepper date="2026-12-10" today={TODAY} onChange={change} />);
    await press('Open the calendar');
    await press('2 Dec 2026');
    expect(change).toHaveBeenLastCalledWith('2026-12-02');
    await press('Go to today');
    expect(change).toHaveBeenLastCalledWith(TODAY);
  });

  it('a typed day can be picked on the calendar too', async () => {
    const change = jest.fn();
    await show(<DateField label="Expense date" value="2026-11-20" onChange={change} />);
    await press('Expense date calendar');
    await press('7 Nov 2026');
    expect(change).toHaveBeenCalledWith('2026-11-07');
  });

  it('with no day yet, the calendar opens on the month of the first day allowed', async () => {
    await show(<DateField label="Till" value="" min="2099-03-10" onChange={jest.fn()} />);
    await press('Till calendar');
    expect(words()).toContain('March 2099');
    expect(find('9 Mar 2099')?.props.disabled).toBe(true);
    expect(find('10 Mar 2099')?.props.disabled).toBe(false);
  });
});

describe('the working days of the days chosen', () => {
  it('says them in words, one day singular, none as no working days', () => {
    expect(workingDaysText(21)).toBe('21 working days');
    expect(workingDaysText(1)).toBe('1 working day');
    expect(workingDaysText(0)).toBe('No working days');
  });

  it('the home line says Working day for one day, the count for more days', () => {
    expect(workingDayTag(1, true)).toBe('Working day');
    expect(workingDayTag(0, true)).toBe('No working day');
    expect(workingDayTag(21, false)).toBe('21 working days');
  });
});
