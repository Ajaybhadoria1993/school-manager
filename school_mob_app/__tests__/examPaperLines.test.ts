/** A paper the admin split into lines shows them next to its marks (2026-12-23). */
import { examDays } from '@/features/exams/timetableModel';

const paper = (parts?: { name: string; max: number | null }[]) => ({
  id: 'p1',
  subject: { name: 'Computer' },
  date: '2026-12-23',
  startTime: '10:00',
  endTime: '10:45',
  classes: [{ id: 'c5', name: 'Class 5', order: 5 }],
  maxMarks: 40,
  ...(parts ? { parts } : {}),
});
const moreOf = (parts?: { name: string; max: number | null }[]) =>
  examDays([paper(parts)])[0].papers[0].more;

describe('the lines of a paper', () => {
  it('are listed with the marks, a line that takes a grade only says so', () => {
    expect(
      moreOf([
        { name: 'Written', max: 30 },
        { name: 'Oral', max: 10 },
        { name: 'Rhymes', max: null },
      ]),
    ).toContain('Written 30, Oral 10, Rhymes (grade)');
  });

  it('are left out for a paper with one box, and for an older server', () => {
    expect(moreOf([])).toBe('40 marks');
    expect(moreOf(undefined)).toBe('40 marks');
  });
});
