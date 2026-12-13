/** A class's week, as the admin reads it: for each day the periods in time order with the subject, the teacher and the time. */
import { buildClassWeek, dateOfDay, openDay, weekdayNumber, weekOfDate, weekRangeLabel, monthTitle, type ClassGrid } from '@/features/timetable/classModel';

const grid: ClassGrid = {
  unit: { label: 'Class 5 - A' },
  status: 'published',
  classTeacher: { id: 't1', name: 'Nidhi Gupta' },
  days: [
    {
      day: 1,
      name: 'Monday',
      slots: [
        { kind: 'break', label: 'Assembly', start: '08:15', end: '08:30', period: null },
        { kind: 'period', label: 'Period 1', start: '08:30', end: '09:10', period: 1 },
        { kind: 'period', label: 'Period 2', start: '09:10', end: '09:50', period: 2 },
        { kind: 'lunch', label: 'Lunch', start: '09:50', end: '10:20', period: null },
        { kind: 'period', label: 'Period 3', start: '10:20', end: '11:00', period: 3 },
      ],
    },
    { day: 2, name: 'Tuesday', slots: [{ kind: 'period', label: 'Period 1', start: '08:30', end: '09:10', period: 1 }] },
  ],
  cells: [
    { day: 1, period: 1, lessons: [{ subjectId: 's1', teacherId: null, room: null }] },
    // A lesson that names its own teacher and room (a substitute or a lab).
    { day: 1, period: 2, lessons: [{ subjectId: 's2', teacherId: 't3', room: 'Lab 2' }] },
    // Two subjects at once (a group of electives).
    { day: 2, period: 1, lessons: [{ subjectId: 's1', teacherId: null, room: null }, { subjectId: 's2', teacherId: null, room: null }] },
  ],
  allotments: [
    { subjectId: 's1', subjectName: 'English', teacherId: 't2', periodsPerWeek: 9 },
    { subjectId: 's2', subjectName: 'Chemistry', teacherId: 't4', periodsPerWeek: 4 },
  ],
  teachers: [
    { id: 't1', name: 'Nidhi Gupta' },
    { id: 't2', name: 'Hemant Soni' },
    { id: 't3', name: 'Ajay Rajput' },
    { id: 't4', name: 'Meera Das' },
  ],
};

describe('buildClassWeek', () => {
  const week = buildClassWeek(grid);
  const monday = week.days.find(d => d.day === 1)!;

  it('keeps the days and the slots in time order, with the breaks where they fall', () => {
    expect(week.days.map(d => d.short)).toEqual(['Mon', 'Tue']);
    expect(monday.lines.map(l => l.kind)).toEqual(['break', 'period', 'period', 'lunch', 'period']);
    expect(monday.lines.map(l => l.start)).toEqual(['08:15', '08:30', '09:10', '09:50', '10:20']);
  });

  it('names the subject and the teacher the class gives it, with the period number', () => {
    expect(monday.lines[1]).toMatchObject({ badge: 'P1', subject: 'English', teacher: 'Hemant Soni', free: false });
  });

  it('a lesson that names its own teacher and room wins over the class list', () => {
    expect(monday.lines[2]).toMatchObject({ subject: 'Chemistry', teacher: 'Ajay Rajput', room: 'Lab 2' });
  });

  it('a period nobody put a lesson in is Free, and so is not counted as filled', () => {
    expect(monday.lines[4]).toMatchObject({ subject: 'Free period', free: true, teacher: '' });
    expect(monday.filled).toBe(2);
    expect(monday.periods).toBe(3);
  });

  it('two subjects at once are both named', () => {
    const tuesday = week.days.find(d => d.day === 2)!;
    expect(tuesday.lines[0].subject).toBe('English / Chemistry');
    expect(tuesday.lines[0].teacher).toBe('Hemant Soni / Meera Das');
  });

  it('lists each subject with its teacher and periods a week, most periods first', () => {
    expect(week.subjects).toEqual([
      { name: 'English', teacher: 'Hemant Soni', perWeek: 9 },
      { name: 'Chemistry', teacher: 'Meera Das', perWeek: 4 },
    ]);
  });
});

describe('openDay', () => {
  const week = buildClassWeek(grid);
  // Monday has two lessons; Tuesday has one; a Sunday with a timing but no lesson.
  const withSunday = buildClassWeek({ ...grid, days: [...grid.days, { day: 7, name: 'Sunday', slots: [{ kind: 'period', label: 'Period 1', start: '08:30', end: '09:10', period: 1 }] }] });

  it('opens on today when the class has lessons that day', () => {
    expect(openDay(week, 2)).toBe(2);
  });

  it('a day with no lesson at all (a Sunday) is not the one to open on: the first day with lessons is', () => {
    expect(openDay(withSunday, 7)).toBe(1);
  });

  it('a class with no lessons anywhere opens on its first day', () => {
    expect(openDay(buildClassWeek({ ...grid, cells: [] }), 3)).toBe(1);
  });
});

describe('dateOfDay', () => {
  it('gives the date of each day of the Monday-to-Sunday week that holds today', () => {
    // Wednesday 9 Dec 2026.
    expect(dateOfDay('2026-12-09', 1)).toBe('2026-12-07');
    expect(dateOfDay('2026-12-09', 3)).toBe('2026-12-09');
    expect(dateOfDay('2026-12-09', 7)).toBe('2026-12-13');
  });

  it('a Sunday belongs to the week that is ending, as the timetable counts it', () => {
    expect(dateOfDay('2026-12-06', 1)).toBe('2026-11-30');
    expect(dateOfDay('2026-12-06', 7)).toBe('2026-12-06');
  });
});

describe('weekOfDate', () => {
  it('numbers a Monday-to-Sunday week by the day its Monday falls on, the way the server does', () => {
    expect(weekOfDate('2026-12-07')).toBe(1);
    expect(weekOfDate('2026-12-13')).toBe(1);
    expect(weekOfDate('2026-12-14')).toBe(2);
    expect(weekOfDate('2026-12-21')).toBe(3);
    expect(weekOfDate('2026-12-28')).toBe(4);
    expect(weekOfDate('2027-01-04')).toBe(1);
    // A Sunday is the end of the week that began on the Monday before: 6 Dec belongs to the week of Monday 30 Nov.
    expect(weekOfDate('2026-12-06')).toBe(4);
  });
});

describe('weekdayNumber', () => {
  it('counts Monday as 1 and Sunday as 7, as the timetable does', () => {
    expect(weekdayNumber('2026-12-07')).toBe(1);
    expect(weekdayNumber('2026-12-06')).toBe(7);
  });
});

describe('the week stepper words (2026-12-09, owner: month and arrows like the web)', () => {
  it('names the month of the week and the dates it runs over', () => {
    expect(monthTitle('2026-12-09')).toBe('December 2026');
    expect(weekRangeLabel('2026-12-09')).toBe('7 – 13 Dec');
    expect(weekRangeLabel('2026-12-13')).toBe('7 – 13 Dec');
  });

  it('says both months when a week crosses the month end, and names the month by its Monday', () => {
    expect(weekRangeLabel('2026-12-02')).toBe('30 Nov – 6 Dec');
    expect(monthTitle('2026-12-06')).toBe('November 2026');
    expect(weekRangeLabel('2026-12-31')).toBe('28 Dec – 3 Jan');
  });
});
