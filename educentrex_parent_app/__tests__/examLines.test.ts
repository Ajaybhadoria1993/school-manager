import { linesText } from '../src/features/exams/lines';

describe('linesText', () => {
  it('shows each line with its marks out of its max, and a grade for a line that took one', () => {
    expect(
      linesText([
        { name: 'Written', max: 30, marks: 26, grade: null },
        { name: 'Oral', max: 10, marks: 8, grade: null },
        { name: 'Rhymes', max: null, marks: null, grade: 'B1' },
      ]),
    ).toBe('Written 26/30 · Oral 8/10 · Rhymes B1');
  });

  it('is empty for a paper with one box, and shows a dash where nothing was given', () => {
    expect(linesText(undefined)).toBe('');
    expect(linesText([])).toBe('');
    expect(
      linesText([
        { name: 'Written', max: 30, marks: null, grade: null },
        { name: 'Rhymes', max: null, marks: null, grade: null },
      ]),
    ).toBe('Written —/30 · Rhymes —');
  });
});
