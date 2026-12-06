/** The school's timings by class and department: who follows which hours, and what each day is made of. */
import {
  classesTitle,
  dayLines,
  groupClasses,
  groupDetails,
  groupSummary,
  timingOn,
  type TimingClass,
  type TimingSchedule,
} from '@/features/timetable/timingModel';

const slot = (kind: string, label: string, start: string, end: string) => ({ kind, label, start, end });
const regular: TimingSchedule = {
  id: 'a-regular',
  name: 'Regular',
  days: [1, 2, 3, 4, 5, 6],
  scope: 'all',
  classIds: [],
  departmentId: null,
  slots: [
    slot('break', 'Assembly', '08:15', '08:30'),
    slot('period', '', '08:30', '09:10'),
    slot('period', '', '09:10', '09:50'),
    slot('lunch', '', '09:50', '10:20'),
    slot('period', '', '10:20', '11:00'),
  ],
};
// Pre-Primary keeps short hours, set for its department; one class of it (Pre-Nursery) leaves even earlier.
const prePrimary: TimingSchedule = {
  id: 'b-pre',
  name: 'Pre-Primary',
  days: [1, 2, 3, 4, 5, 6],
  scope: 'only',
  classIds: [],
  departmentId: 'dp',
  slots: [slot('period', '', '08:15', '08:55'), slot('period', '', '08:55', '09:35')],
};
const earlier: TimingSchedule = {
  id: 'c-early',
  name: 'Pre-Nursery',
  days: [1, 2, 3, 4, 5, 6],
  scope: 'only',
  classIds: ['pn'],
  departmentId: null,
  slots: [slot('period', '', '08:15', '08:55')],
};
const klass = (id: string, name: string, order: number, departmentId: string | null): TimingClass => ({ id, name, order, departmentId });
const classes = [
  klass('pn', 'Pre-Nursery', 1, 'dp'),
  klass('n', 'Nursery', 2, 'dp'),
  klass('l', 'LKG', 3, 'dp'),
  klass('c1', 'Class 1', 4, 'dm'),
  klass('c2', 'Class 2', 5, 'dm'),
];
const schedules = [regular, prePrimary, earlier];

describe('timingOn', () => {
  it("a class's own timing beats its department's, which beats the school's", () => {
    expect(timingOn(schedules, classes[0], 1)?.name).toBe('Pre-Nursery');
    expect(timingOn(schedules, classes[1], 1)?.name).toBe('Pre-Primary');
    expect(timingOn(schedules, classes[3], 1)?.name).toBe('Regular');
  });

  it('a day no timing covers, and a department holiday (no periods), are days with no school', () => {
    expect(timingOn(schedules, classes[3], 7)).toBeNull();
    // A department's holiday beats the school's timing: its classes have no school that day, a class of another department still does.
    const holiday = { ...prePrimary, id: 'd-holiday', days: [6], slots: [] };
    expect(timingOn([regular, holiday], classes[1], 6)).toBeNull();
    expect(timingOn([regular, holiday], classes[3], 6)?.name).toBe('Regular');
  });
});

describe('groupClasses', () => {
  const groups = groupClasses(schedules, classes);

  it('classes that follow the same timing every day are one group, in the school order', () => {
    expect(groups.map(g => g.classes.map(c => c.name))).toEqual([['Pre-Nursery'], ['Nursery', 'LKG'], ['Class 1', 'Class 2']]);
  });

  it('a group says its days with the timing it keeps on each', () => {
    expect(groups[2].days).toEqual([{ days: [1, 2, 3, 4, 5, 6], schedule: regular }]);
  });

  it('classes whose own timings have the same rows are one group, whatever the timings are called', () => {
    const twin = { ...earlier, id: 'f-twin', name: 'Nursery', classIds: ['n'] };
    const twin2 = { ...earlier, id: 'g-twin', name: 'LKG', classIds: ['l'] };
    const merged = groupClasses([regular, prePrimary, earlier, twin, twin2], classes);
    expect(merged.map(g => g.classes.map(c => c.name))).toEqual([['Pre-Nursery', 'Nursery', 'LKG'], ['Class 1', 'Class 2']]);
  });

  it('a class on a different timing on Saturday is its own group, with its days split', () => {
    const saturday = { ...regular, id: 'e-sat', name: 'Saturday', days: [6], slots: [slot('period', '', '08:30', '10:30')] };
    const split = groupClasses([{ ...regular, days: [1, 2, 3, 4, 5] }, saturday], classes.slice(3));
    expect(split).toHaveLength(1);
    expect(split[0].days.map(d => d.days)).toEqual([[1, 2, 3, 4, 5], [6]]);
  });
});

describe('what a group reads', () => {
  const [one, many, all] = groupClasses(schedules, classes);

  it('names its classes: one class, the classes, or all of a department', () => {
    expect(classesTitle(one.classes, 3)).toBe('Pre-Nursery');
    expect(classesTitle(many.classes, 3)).toBe('Nursery, LKG');
    expect(classesTitle(all.classes, 2)).toBe('All 2 classes');
    expect(classesTitle([...classes], 9)).toBe('Pre-Nursery, Nursery, +3 more');
  });

  it('says days, periods and hours in one line', () => {
    expect(groupSummary(all)).toBe('Mon – Sat · 3 periods · 8:15 AM – 11:00 AM');
  });

  it("opens to the day's rows named Assembly, Period 1, Period 2, Lunch with their times", () => {
    expect(dayLines(regular)).toEqual([
      ['Assembly', '8:15 AM – 8:30 AM'],
      ['Period 1', '8:30 AM – 9:10 AM'],
      ['Period 2', '9:10 AM – 9:50 AM'],
      ['Lunch', '9:50 AM – 10:20 AM'],
      ['Period 3', '10:20 AM – 11:00 AM'],
    ]);
    expect(groupDetails(all)[0]).toEqual(['Classes', 'Class 1, Class 2']);
    expect(groupDetails(all)[1]).toEqual(['Mon – Sat', 'Regular']);
  });
});
