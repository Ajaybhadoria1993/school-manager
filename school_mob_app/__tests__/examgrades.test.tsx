/** A grade where marks would be, the lines of the school's marksheet (Written, Oral), and the class's marksheets on that template (2026-12-20). */
import React from 'react';
import { Alert, Text, TextInput } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import {
  linesProblem,
  savedEntry,
  sendOf,
  type MarksSheet,
  type MarksStudent,
} from '@/features/exams/model';
import { marksheetHtml, type ClassMarksheets } from '@/features/exams/marksheetPage';
import { ExamMarksScreen } from '@/features/exams/ui/ExamMarksScreen';
import { MarksheetScreen } from '@/features/exams/ui/MarksheetScreen';
import { marksheetSection } from '@/features/pages/defs/exams';

// The page is drawn outside a navigator here.
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ dispatch: jest.fn() }),
  usePreventRemove: jest.fn(),
}));

const ref = { paperId: 'p1', classId: 'c5', sectionId: null };
const LINES = [
  { name: 'Written', max: 80 },
  { name: 'Oral', max: 20 },
];
const SCALE = [
  { name: 'A', from: 80, to: 90 },
  { name: 'B', from: 60, to: 80 },
];
const child = (id: string, name: string, over: Partial<MarksStudent> = {}): MarksStudent => ({
  id,
  name,
  admissionNumber: `ADM-${id}`,
  rollNumber: 1,
  marks: null,
  absent: false,
  grade: null,
  parts: [],
  ...over,
});
const sheetOf = (over: Partial<MarksSheet> = {}): MarksSheet => ({
  paperId: 'p1',
  label: 'Class 5',
  exam: { id: 'e1', name: 'Half-Yearly Exam' },
  subject: { id: 'english', name: 'English' },
  date: '2026-12-03',
  startTime: '09:00',
  endTime: '10:00',
  maxMarks: 50,
  topic: null,
  held: true,
  canWrite: true,
  entry: null,
  limited: true,
  marked: 0,
  average: null,
  lines: [],
  scale: SCALE,
  students: [child('s1', 'Asha Verma')],
  ...over,
});

const MARKSHEETS: ClassMarksheets = {
  label: 'Class 5',
  school: { name: 'Sunrise <b>School</b>', address: 'Shivpuri', email: null, phone: null, topLine: null, logoUrl: '/public/schools/1/logo', session: '2026-2027' },
  letterhead: { layout: 'classic', color: '#1e2a6e', textSize: 'medium', title: 'PROGRESS REPORT', titleColor: null, showSession: true, fieldStyle: 'lines', signaturesInTable: false, watermarkLogo: false, watermarkName: false, name: null, topLine: null, address: null, email: null, phone: null, showLogo: true, signatures: ['Principal Signature'], footerNote: null },
  boardLogo: null,
  template: { tableTitle: null, totalColumn: null, totalRow: 'Total', percentageRow: null, summaryPairs: false, summary: [{ key: 'total', label: 'Total marks' }, { key: 'percentage', label: 'Percentage' }] },
  unplaced: ['Science'],
  students: ['Asha Verma', 'Kabir Rao'].map((name, i) => ({
    id: `s${i}`,
    name,
    rollNumber: i + 1,
    fields: [{ label: 'Student Name', value: name, size: 'full' }],
    sheet: { columns: [{ label: 'TERM - I', max: null }], rowMax: null, lines: [{ label: 'English Oral', cells: ['B'], total: '' }], graded: [], totalRow: ['14'], percentages: ['70%'], grandTotal: '14', grandPercentage: '70%', groups: [], total: '14', outOf: 20 },
    summary: [{ label: 'Percentage', value: '70%' }],
  })),
};

let served: unknown = sheetOf();
const asked: { method: string; url: string; body: unknown; params: unknown }[] = [];
let client: QueryClient;
let tree: ReactTestRenderer.ReactTestRenderer;

const settle = async () => {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    });
  }
};
const words = () =>
  tree.root
    .findAllByType(Text)
    .map(node => [node.props.children].flat().join(''))
    .join('\n');
const labelled = (label: string) => tree.root.findAll(n => n.props.accessibilityLabel === label);
const press = async (label: string) => {
  const target = labelled(label).filter(n => typeof n.props.onPress === 'function').at(-1);
  if (!target) {
    throw new Error(`no button "${label}"`);
  }
  await act(async () => target.props.onPress());
  await settle();
};
const box = (label: string) => labelled(label).filter(n => n.type === TextInput)[0];
const type = async (label: string, text: string) => act(async () => box(label).props.onChangeText(text));
const put = (url: string) => asked.find(a => a.method === 'put' && a.url === url)?.body;

async function show(node: React.ReactNode) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => {
    tree = ReactTestRenderer.create(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
  });
  await settle();
}
const marksScreen = () => <ExamMarksScreen sheetRef={ref} title="English" onBack={jest.fn()} />;

beforeEach(() => {
  served = sheetOf();
  asked.length = 0;
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.at(-1)?.onPress?.());
  authedApi.defaults.adapter = async config => {
    asked.push({
      method: String(config.method),
      url: String(config.url),
      body: config.data ? JSON.parse(String(config.data)) : undefined,
      params: config.params,
    });
    const data = String(config.url) === '/requests/mine' ? { items: [] } : served;
    return { status: 200, statusText: '', headers: {}, config, data: { success: true, data } };
  };
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

describe('the rules of grades and lines', () => {
  it('fills every line of a child or none, within what each line is out of', () => {
    const entry = (written: string, oral: string, grade: string | null = null) => ({ marks: '', absent: false, parts: [{ marks: written, grade: null }, { marks: oral, grade }] });
    expect(linesProblem(LINES, [entry('', '')])).toBeNull();
    expect(linesProblem(LINES, [entry('60', '')])).toBe('Fill every box of a child, or leave all of them empty');
    expect(linesProblem(LINES, [entry('81', '1')])).toBe('Written is out of 80');
    expect(linesProblem(LINES, [entry('60', '', 'B')])).toBeNull();
  });

  it('sends a grade as a grade, and says nothing of grades for plain numbers', () => {
    const s = child('s1', 'Asha');
    expect(sendOf(s, { marks: '40', absent: false, grade: null })).toEqual({ studentId: 's1', marks: 40, absent: false });
    expect(sendOf(s, { marks: '', absent: false, grade: 'A' })).toStrictEqual({ studentId: 's1', marks: null, absent: false, grade: 'A' });
    expect(sendOf(s, { marks: '', absent: false, parts: [{ marks: '60', grade: null }, { marks: '', grade: 'B' }] }, LINES)).toEqual({
      studentId: 's1',
      marks: null,
      absent: false,
      parts: [
        { name: 'Written', marks: 60, grade: null, absent: false },
        { name: 'Oral', marks: null, grade: 'B', absent: false },
      ],
    });
    // A saved grade reads as the grade, not as the number it counts as.
    expect(savedEntry(child('s1', 'Asha', { marks: 42.5, grade: 'A' }))).toEqual({ marks: '', grade: 'A', absent: false });
  });

});

describe('entering marks or grades', () => {
  it('offers the school’s own grades, whatever they are called', async () => {
    served = sheetOf({ scale: [{ name: 'Star', from: 75, to: 100 }, { name: 'Good', from: 0, to: 74 }] });
    await show(marksScreen());
    await press('Grade');
    await press('Grade of Asha Verma');
    expect(words()).toContain('75–100%');
    await press('Grade Star');
    await press('Save marks');
    expect(put('/exams/papers/p1/marks')).toMatchObject({ marks: [{ studentId: 's1', marks: null, grade: 'Star' }] });
  });

  it('takes grades only where the school says so, and numbers only where it says that', async () => {
    served = sheetOf({ give: 'grades' });
    await show(marksScreen());
    expect(labelled('Grade of Asha Verma').length).toBeGreaterThan(0);
    expect(box('Marks of Asha Verma')).toBeUndefined();
    expect(labelled('Grade')).toHaveLength(0);
    await act(async () => tree.unmount());
    client.clear();

    served = sheetOf({ give: 'marks' });
    await show(marksScreen());
    expect(box('Marks of Asha Verma')).toBeDefined();
    expect(labelled('Grade of Asha Verma')).toHaveLength(0);
  });

  it('gives a child a grade instead of a number', async () => {
    await show(marksScreen());
    await press('Grade');
    await press('Grade of Asha Verma');
    await press('Grade A');
    await press('Save marks');
    expect(put('/exams/papers/p1/marks')).toMatchObject({ marks: [{ studentId: 's1', marks: null, absent: false, grade: 'A' }] });
  });

  it('has a box for each line of the school’s marksheet, a number or a grade in each', async () => {
    served = sheetOf({ lines: LINES, maxMarks: 100 });
    await show(marksScreen());
    expect(words()).toContain('Written (80)');
    await type('Marks of Asha Verma, Written', '60');
    await press('Grade');
    await press('Grade of Asha Verma, Oral');
    await press('Grade B');
    await press('Save marks');
    expect(put('/exams/papers/p1/marks')).toEqual({
      classId: 'c5',
      sectionId: null,
      maxMarks: 100,
      marks: [
        {
          studentId: 's1',
          marks: null,
          absent: false,
          parts: [
            { name: 'Written', marks: 60, grade: null, absent: false },
            { name: 'Oral', marks: null, grade: 'B', absent: false },
          ],
        },
      ],
    });
  });
});

describe('the marksheet preview', () => {
  it('draws the school’s template with the child’s marks, and shows the school’s words as words', () => {
    const html = marksheetHtml(MARKSHEETS, MARKSHEETS.students[0], 'https://api.test/api/v1');
    expect(html).toContain('Sunrise &lt;b&gt;School&lt;/b&gt;');
    expect(html).not.toContain('<b>School</b>');
    expect(html).toContain('https://api.test/api/v1/public/schools/1/logo');
    expect(html).toContain('ms-classic');
    expect(html).toContain('<th scope="row">English Oral</th><td>B</td>');
    expect(html).toContain('Session - 2026-2027');
  });

  it('shows one child at a time, with the next one a press away, and what the template leaves out', async () => {
    served = MARKSHEETS;
    await show(<MarksheetScreen classId="c5" sectionId={null} label="Class 5" onBack={jest.fn()} />);
    expect(asked[0]).toMatchObject({ url: '/exams/marksheets', params: { classId: 'c5', sectionId: 'none' } });
    expect(words()).toContain('Asha Verma');
    expect(words()).toContain('1 of 2');
    expect(words()).toContain('Not on the marksheet: Science');
    await press('Next student');
    expect(words()).toContain('Kabir Rao');
  });

  it('is a row for each class on the results page', () => {
    expect(marksheetSection([{ classId: 'c5', sectionId: null, label: 'Class 5' }])).toMatchObject([
      { title: 'Marksheet', rows: [{ title: 'Class 5', marksheet: { classId: 'c5', sectionId: null, label: 'Class 5' } }] },
    ]);
    expect(marksheetSection([])).toEqual([]);
  });
});
