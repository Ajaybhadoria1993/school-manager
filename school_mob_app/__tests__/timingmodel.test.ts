/** The school's timings by class and department: who follows which hours, and what each day is made of. */
import {
  classHours,
  dayLines,
  groupClasses,
  periodLengths,
  schoolHours,
  timingCards,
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

describe('the cards of the page', () => {
  const departments = [
    { id: 'dp', name: 'Pre-Primary' },
    { id: 'dm', name: 'Primary' },
  ];

  it('the whole school first with the classes that follow it, then only the timings that differ', () => {
    const { school, own } = timingCards(schedules, departments, classes);
    expect(school).toMatchObject({ title: 'Whole school', count: '2 of 5 classes', classes: [{ department: 'Primary', names: 'Class 1, Class 2' }] });
    expect(own.map(c => [c.title, c.count])).toEqual([['Pre-Nursery', '1 class'], ['Nursery, LKG', '2 classes']]);
  });

  it('a department whose classes all keep its timing is one card under its name, with its classes', () => {
    const { own } = timingCards([regular, prePrimary], departments, classes);
    expect(own).toHaveLength(1);
    expect(own[0]).toMatchObject({ title: 'Pre-Primary', count: '3 classes', classes: [{ department: null, names: 'Pre-Nursery, Nursery, LKG' }] });
  });

  it('a class whose own timing has the same rows as the school’s is not different', () => {
    const same = { ...regular, id: 'h-same', name: 'Class 1', scope: 'only' as const, classIds: ['c1'] };
    const { school, own } = timingCards([regular, same], departments, classes);
    expect(school.count).toBe('All 5 classes');
    expect(own).toEqual([]);
  });

  it('with no timing at all the school’s card has no day', () => {
    expect(timingCards([], departments, classes)).toMatchObject({ school: { days: [], count: 'All 5 classes' }, own: [] });
  });

  it('says the hours, and how many minutes the periods are', () => {
    expect(schoolHours(regular)).toBe('8:15 AM – 11:00 AM');
    // A class's own card runs from Period 1, not the assembly.
    expect(classHours(regular)).toBe('8:30 AM – 11:00 AM');
    expect(periodLengths(regular)).toBe('40 min each');
    const long = { ...regular, slots: [...regular.slots, slot('period', '', '11:00', '11:50')] };
    expect(periodLengths(long)).toBe('3 × 40 min, 1 × 50 min');
    expect(periodLengths({ ...long, slots: [...long.slots, slot('period', '', '11:50', '12:25')] })).toBe('35 to 50 min');
  });

  it("a day's rows are named Assembly, Period 1, Period 2, Lunch with their times and minutes", () => {
    expect(dayLines(regular).map(l => [l.label, l.time, l.minutes])).toEqual([
      ['Assembly', '8:15 AM – 8:30 AM', 15],
      ['Period 1', '8:30 AM – 9:10 AM', 40],
      ['Period 2', '9:10 AM – 9:50 AM', 40],
      ['Lunch', '9:50 AM – 10:20 AM', 30],
      ['Period 3', '10:20 AM – 11:00 AM', 40],
    ]);
  });
});
