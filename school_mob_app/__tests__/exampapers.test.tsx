/**
 * My exams > My papers (2026-12-09, the owner: "ek aur tab ... sirf uss teacher ka: english ka exam, ess class ka, etni date, etne bje tak, room
 * number ... apne chapters likh pau"; 2026-12-10: "koe cheez send to admin nhi ... wo edit bhi kr paye"): each of the teacher's papers with its
 * date, time and room, grouped by whether its chapters are written; they are written behind the Syllabus button, saved at once and shown in the
 * exam time table.
 */
import React from 'react';
import { Alert, Text, TextInput } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { addDays, todayInIndia } from '@/core/utils/dates';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import {
  chaptersStatus,
  paperSections,
  type ChaptersState,
  type MyExamPaper,
} from '@/features/exams/chaptersModel';
import { examDays } from '@/features/exams/timetableModel';
import { AddClassTestScreen } from '@/features/classtests/ui/AddClassTestScreen';
import { ClassTestMarksScreen } from '@/features/classtests/ui/ClassTestMarksScreen';
import { newTestProblems, testMarksProblem } from '@/features/classtests/model';
import {
  classSheetSections,
  classTestSections,
  classTestState,
} from '@/features/pages/defs/exams';
import { PageViewScreen } from '@/features/pages/ui/PageViewScreen';

jest.mock('@/navigation/routes', () => ({
  useRootNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

const NONE: ChaptersState = { approved: null };
const mine = (
  paperId: string,
  subject: string,
  date: string,
  chapters: ChaptersState = NONE,
  over: Partial<MyExamPaper> = {},
): MyExamPaper => ({
  paperId,
  classId: 'c5',
  className: 'Class 5',
  subject: { name: subject },
  date,
  startTime: '09:00',
  endTime: '12:00',
  reportTime: '08:30',
  holiday: null,
  rooms: ['Room 101'],
  chapters,
  ...over,
});

describe('chapters status', () => {
  it('is written or not; photos alone count as written', () => {
    expect(chaptersStatus(NONE)).toBe('none');
    expect(chaptersStatus({ approved: 'Ch 1' })).toBe('written');
    expect(chaptersStatus({ approved: '' })).toBe('written');
  });

  it('groups the papers, the ones to write first, each group in the order the papers are sat', () => {
    const sections = paperSections([
      mine('p4', 'Hindi', '2027-02-18', { approved: 'Ch 1' }),
      mine('p2', 'Maths', '2027-02-16'),
      mine('p1', 'English', '2027-02-15'),
      mine('p3', 'Science', '2027-02-17', { approved: 'Ch 1 to 3' }),
    ]);
    expect(sections.map(s => [s.title, s.rows.map(r => r.title)])).toEqual([
      ['Not written', ['English · Class 5', 'Maths · Class 5']],
      ['Written', ['Science · Class 5', 'Hindi · Class 5']],
    ]);
  });
});

describe('a paper of a subject the teacher does not write the topics of', () => {
  it('is listed, its syllabus only to read', () => {
    const [section] = paperSections([
      mine('p1', 'English', '2027-02-15', NONE, { canWriteChapters: false }),
    ]);
    expect(section.rows[0].title).toBe('English · Class 5');
    expect(section.rows[0].chapters?.canWrite).toBe(false);
  });
});

describe('the exam time table', () => {
  it('shows the written chapters: plain for one class, class by class for several', () => {
    const days = examDays([
      {
        id: 'p1',
        subject: { name: 'English' },
        date: '2027-02-15',
        startTime: '09:00',
        endTime: '12:00',
        classes: [{ id: 'c5', name: 'Class 5', order: 5 }],
        chapters: [{ classId: 'c5', text: 'Ch 1 to 4' }],
      },
      {
        id: 'p2',
        subject: { name: 'Maths' },
        date: '2027-02-16',
        startTime: '09:00',
        endTime: '12:00',
        classes: [
          { id: 'c5', name: 'Class 5', order: 5 },
          { id: 'c6', name: 'Class 6', order: 6 },
        ],
        chapters: [
          { classId: 'c6', text: 'Ch 2' },
          { classId: 'c5', text: 'Ch 1' },
        ],
      },
      {
        id: 'p3',
        subject: { name: 'Hindi' },
        date: '2027-02-17',
        startTime: '09:00',
        endTime: '12:00',
        classes: [{ id: 'c5', name: 'Class 5', order: 5 }],
      },
    ]);
    expect(days.map(d => d.papers[0].chapters)).toEqual([
      'Syllabus: Ch 1 to 4',
      'Syllabus\nClass 5: Ch 1\nClass 6: Ch 2',
      '',
    ]);
  });
});

let tree: ReactTestRenderer.ReactTestRenderer;
let client: QueryClient;
let papers: MyExamPaper[] = [];
const asked: { method: string; url: string; data: unknown }[] = [];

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
const press = async (label: string) => {
  const node = tree.root
    .findAll(
      n =>
        (n.props.accessibilityLabel === label || n.props.title === label) &&
        typeof n.props.onPress === 'function',
    )
    .at(0);
  if (!node) throw new Error(`No ${label}`);
  await act(async () => node.props.onPress());
  await settle();
};

const EXAM = {
  id: 'e1',
  name: 'Half Yearly',
  typeLabel: 'Half yearly',
  startDate: '2027-02-15',
  endDate: '2027-02-26',
  status: 'running',
  paperCount: 2,
  classCount: 1,
  note: null,
};

beforeEach(() => {
  asked.length = 0;
  papers = [
    mine('p1', 'English', '2027-02-15'),
    mine('p2', 'Maths', '2027-02-16', { approved: 'Ch 1 to 6', id: 'ch2', changeableUntil: '2099-01-01T05:00:00.000Z' }),
  ];
  authedApi.defaults.adapter = async config => {
    const url = String(config.url);
    asked.push({
      method: String(config.method),
      url,
      data:
        config.data instanceof FormData
          ? config.data
          : config.data
          ? JSON.parse(String(config.data))
          : undefined,
    });
    const data =
      url === '/exams/teacher'
        ? {
            items: [EXAM],
            exam: { ...EXAM, papers: [], rooms: [], myPapers: papers },
          }
        : { items: [] };
    return {
      status: 200,
      statusText: '',
      headers: {},
      config,
      data: { success: true, data },
    };
  };
  useSession.setState({
    user: {
      id: 'me',
      name: 'Dev',
      role: 'teacher',
      tenantId: 's1',
    } as AuthUser,
  });
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

async function open() {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  await act(async () => {
    tree = ReactTestRenderer.create(
      <QueryClientProvider client={client}>
        <PageViewScreen title="My exams" />
      </QueryClientProvider>,
    );
  });
  await settle();
}

describe('My exams > My papers', () => {
  it('lists the teacher’s papers by where their chapters stand, with date, time and room', async () => {
    await open();
    expect(words()).toContain('Exam time table');
    await press('My papers');
    const text = words();
    for (const line of [
      'Not written',
      'English · Class 5',
      '9:00 AM – 12:00 PM · Room 101',
      'Written',
      'Maths · Class 5',
    ])
      expect(text).toContain(line);
    expect(text.indexOf('English · Class 5')).toBeLessThan(
      text.indexOf('Maths · Class 5'),
    );
  });

  const box = () =>
    tree.root.find(
      n =>
        n.props.accessibilityLabel === 'Exam syllabus of English · Class 5' &&
        typeof n.props.onChangeText === 'function',
    );
  const buttons = (title: string) =>
    tree.root.findAll(n => n.props.title === title);

  const labels = () =>
    tree.root
      .findAll(
        n =>
          typeof n.props.onPress === 'function' &&
          /^(Preview|Change|Write syllabus)/.test(
            n.props.accessibilityLabel ?? '',
          ),
      )
      .map(n => n.props.accessibilityLabel as string)
      .filter((label, i, all) => all.indexOf(label) === i);
  /** Save, then Yes on "Are you sure?". */
  const saveAndSayYes = async () => {
    const question = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_t, _m, given) => {
        given?.find(b => b.text === 'Yes, save')?.onPress?.();
      });
    await press('Save');
    question.mockRestore();
  };
  const written: ChaptersState = {
    id: 'ch1',
    approved: 'Ch 1 to 4',
    changeableUntil: new Date(Date.now() + 5 * 60_000).toISOString(),
    writtenAt: '2026-12-10T09:56:00.000Z',
    changedAt: null,
    writtenBy: 'Anjali Gupta',
  };

  it('a card has its buttons on it, like CW & Homework; once written it has Preview and Change at once', async () => {
    await open();
    await press('My papers');
    expect(words()).toContain('Come by 8:30 AM');
    expect(words()).not.toContain('Ch 1 to 6');
    expect(labels()).toEqual([
      'Write syllabus of English · Class 5',
      'Preview Maths · Class 5',
      'Change Maths · Class 5',
    ]);
    await press('Preview Maths · Class 5');
    expect(words()).toContain('Ch 1 to 6');
    await press('Close');

    await press('Write syllabus of English · Class 5');
    expect(words()).not.toMatch(/admin/i);
    await press('Save');
    expect(words()).toContain('Write the syllabus or add a photo');
    await act(async () => box().props.onChangeText('  Ch 1 to 4 '));
    // What the server will say once it is saved.
    papers = [mine('p1', 'English', '2027-02-15', written)];
    await saveAndSayYes();
    expect(asked.find(a => a.method === 'put')).toEqual({
      method: 'put',
      url: '/exams/papers/p1/chapters',
      data: { classId: 'c5', text: 'Ch 1 to 4' },
    });
    expect(buttons('Save')).toHaveLength(0);
    expect(labels()).toEqual([
      'Preview English · Class 5',
      'Change English · Class 5',
    ]);
  });

  it('a written one says when, by whom and until when it changes; Change opens ready to write', async () => {
    papers = [mine('p1', 'English', '2027-02-15', written)];
    await open();
    await press('My papers');
    expect(words()).toMatch(/Written .*10 Dec.* by Anjali Gupta/);
    expect(words()).toContain('Change till ');
    expect(words()).not.toContain('Last changed');
    await press('Change English · Class 5');
    expect(box().props.value).toBe('Ch 1 to 4');
    await act(async () => box().props.onChangeText('Ch 1 to 5'));
    await saveAndSayYes();
    expect(asked.find(a => a.method === 'put')?.data).toEqual({
      classId: 'c5',
      text: 'Ch 1 to 5',
    });
  });

  it('after the 15 minutes there is Request to change in place of Change, with the saved photos to open', async () => {
    papers = [
      mine('p1', 'English', '2027-02-15', {
        ...written,
        approvedFiles: [
          { id: 'f1', name: 'page.jpg', contentType: 'image/jpeg' },
        ],
        changedAt: '2026-12-10T11:02:00.000Z',
        changeableUntil: undefined,
      }),
    ];
    await open();
    await press('My papers');
    expect(words()).toMatch(/Last changed .*10 Dec.* by Anjali Gupta/);
    expect(words()).not.toContain('Change till');
    expect(labels()).toEqual(['Preview English · Class 5']);
    expect(
      tree.root.findAll(
        n =>
          n.props.accessibilityLabel ===
          'Request to change the exam syllabus of English · Class 5',
      ).length,
    ).toBeGreaterThan(0);
    await press('Preview English · Class 5');
    await press('Open saved syllabus photo 1');
    expect(asked.map(a => a.url)).toContain('/exams/chapter-files/f1');
  });

  it('a subject whose syllabus another teacher writes is only previewed, and has nothing while unwritten', async () => {
    papers = [
      mine('p1', 'English', '2027-02-15', written, { canWriteChapters: false }),
      mine('p2', 'Maths', '2027-02-16', NONE, { canWriteChapters: false }),
    ];
    await open();
    await press('My papers');
    expect(labels()).toEqual(['Preview English · Class 5']);
    expect(words()).not.toContain('Change till');
  });

  it('a photo can be taken for the syllabus and goes with what is kept', async () => {
    papers = [
      mine('p1', 'English', '2027-02-15', {
        approved: 'Ch 1',
        approvedFiles: [
          { id: 'f1', name: 'page.jpg', contentType: 'image/jpeg' },
        ],
        id: 'ch1',
        changeableUntil: written.changeableUntil,
      }),
    ];
    const { launchImageLibrary } = jest.requireMock(
      'react-native-image-picker',
    );
    launchImageLibrary.mockResolvedValueOnce({
      assets: [
        { uri: 'file:///new.jpg', fileName: 'new.jpg', type: 'image/jpeg' },
      ],
    });
    await open();
    await press('My papers');
    await press('Change English · Class 5');
    await press('Choose syllabus photo');
    await saveAndSayYes();
    const sent = asked.find(a => a.method === 'put');
    expect(sent?.data).toBeInstanceOf(FormData);
  });
});

describe('My class marksheet (Result)', () => {
  it('is a row per child with a line per subject: marks, Absent, a dash, or the day of a paper not held yet', () => {
    const [section] = classSheetSections([
      {
        label: 'Class 5',
        papers: [
          {
            id: 'p1',
            subject: { name: 'English' },
            date: '2027-02-15',
            held: true,
          },
          {
            id: 'p2',
            subject: { name: 'Hindi' },
            date: '2027-02-20',
            held: false,
          },
        ],
        students: [
          {
            id: 'a',
            name: 'Asha Verma',
            rollNumber: 1,
            results: [{ marks: 40, absent: false, outOf: 50 }, null],
            total: 40,
            outOf: 50,
            percent: 80,
          },
          {
            id: 'k',
            name: 'Kabir Rao',
            rollNumber: null,
            results: [null, null],
            total: null,
            outOf: 0,
            percent: null,
          },
        ],
      },
    ]);
    expect(section.title).toBe('My class · Class 5');
    const [asha, kabir] = section.rows;
    expect(asha.tag).toBe('80%');
    expect(asha.sub).toContain('Roll 1');
    expect(asha.sub).toContain('40 / 50');
    expect(asha.details?.[0]).toEqual(['English', '40 / 50']);
    expect(asha.details?.[1][0]).toBe('Hindi');
    expect(asha.details?.[1][1]).toMatch(/^on /);
    expect(kabir.sub).toContain('No marks yet');
    expect(kabir.tag).toBeUndefined();
    expect(kabir.details?.[0]).toEqual(['English', '–']);
  });
});

describe('Class tests', () => {
  const test = (
    id: string,
    date: string,
    marked: number,
    over: Record<string, unknown> = {},
  ) => ({
    id,
    classId: 'c5',
    sectionId: null,
    subjectName: 'English',
    date,
    topic: 'Poems',
    maxMarks: 20,
    marked,
    average: null,
    label: 'Class 5',
    by: 'Dev Patel',
    children: 2,
    ...over,
  });

  it('the state is Coming before the day, Marks due on or after it, Marks in once a mark is entered', () => {
    expect(classTestState(test('a', '2026-12-18', 0), '2026-12-10')).toBe(
      'coming',
    );
    expect(classTestState(test('a', '2026-12-10', 0), '2026-12-10')).toBe(
      'due',
    );
    expect(classTestState(test('a', '2026-12-01', 1), '2026-12-10')).toBe('in');
  });

  it('groups the tests with the ones that need marks first; every row opens its test', () => {
    const sections = classTestSections(
      [
        test('c', '2026-12-01', 2, { average: 80, topic: 'Letters' }),
        test('a', '2026-12-18', 0),
        test('b', '2026-12-05', 0, { topic: 'Verbs' }),
      ],
      '2026-12-10',
    );
    expect(sections.map(s => [s.title, s.rows.map(r => r.id)])).toEqual([
      ['Marks due', ['b']],
      ['Coming', ['a']],
      ['Marks in', ['c']],
    ]);
    const [due, coming, marksIn] = sections.map(s => s.rows[0]);
    expect(due.title).toBe('English: Verbs');
    expect(due.sub).toContain('Class 5');
    expect(due.sub).toContain('0 of 2 marked');
    expect(due.sub).toContain('Dev Patel');
    expect(coming.sub).not.toContain('marked');
    expect(coming.classTest).toEqual({ id: 'a', title: 'English: Poems' });
    expect(marksIn.tag).toBe('80% avg');
    expect(marksIn.classTest?.id).toBe('c');
  });

  it('says so when there is no class test', () => {
    expect(classTestSections([], '2026-12-10')).toEqual([
      { rows: [], empty: 'No class test yet.' },
    ]);
  });
});

describe('Class tests page filters, as on the website', () => {
  const row = (id: string, classId: string, label: string, date: string) => ({
    id,
    classId,
    sectionId: null,
    label,
    subjectName: 'English',
    topic: `Topic ${id}`,
    date,
    maxMarks: 20,
    marked: 0,
    average: null,
    by: 'Dev Patel',
    children: 2,
  });
  let queries: QueryClient;
  let page: ReactTestRenderer.ReactTestRenderer;

  const wait = async () => {
    for (let i = 0; i < 6; i += 1) {
      await act(async () => {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
      });
    }
  };
  const onPage = () =>
    page.root
      .findAllByType(Text)
      .map(n => [n.props.children].flat().join(''))
      .join('\n');
  const tapChip = async (label: string) => {
    const chip = page.root
      .findAll(
        n =>
          n.props.accessibilityLabel === label &&
          typeof n.props.onPress === 'function',
      )
      .at(0)!;
    await act(async () => chip.props.onPress());
  };

  beforeEach(async () => {
    authedApi.defaults.adapter = async config => ({
      status: 200,
      statusText: '',
      headers: {},
      config,
      data: {
        success: true,
        data: {
          items: [
            row('a', 'c1', 'Class 1', '2099-01-10'),
            row('b', 'c2', 'Class 2', '2020-01-10'),
          ],
          classes: [],
        },
      },
    });
    queries = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    });
    await act(async () => {
      page = ReactTestRenderer.create(
        <QueryClientProvider client={queries}>
          <PageViewScreen title="School class tests" />
        </QueryClientProvider>,
      );
    });
    await wait();
  });

  afterEach(async () => {
    await act(async () => page.unmount());
    queries.clear();
  });

  it('shows one class’s tests, or one status, from the list already read', async () => {
    expect(onPage()).toContain('Topic a');
    expect(onPage()).toContain('Topic b');
    await tapChip('Class 2');
    expect(onPage()).not.toContain('Topic a');
    expect(onPage()).toContain('Topic b');
    // A group with nothing left in it is not named.
    expect(onPage()).not.toContain('Coming\nEnglish');
    await tapChip('All classes');
    await tapChip('Coming');
    expect(onPage()).toContain('Topic a');
    expect(onPage()).not.toContain('Topic b');
  });

  it('says so when the filters leave nothing', async () => {
    await tapChip('Class 2');
    await tapChip('Marks in');
    expect(onPage()).toContain('No test here');
    await tapChip('All');
    expect(onPage()).toContain('Topic b');
  });
});

describe('Class test form and marks', () => {
  it('names what is missing in the words of the website', () => {
    expect(
      newTestProblems({
        unit: '',
        subjectId: '',
        date: '',
        topic: ' ',
        out: '',
      }),
    ).toEqual({
      unit: 'Choose the class',
      subject: 'Choose the subject',
      date: 'Choose the test day',
      topic: 'Write the topic',
      out: '1 to 1000',
    });
    expect(
      newTestProblems({
        unit: 'c5:none',
        subjectId: 's',
        date: '2026-12-18',
        topic: 'Poems',
        out: '20',
      }),
    ).toEqual({});
    expect(
      newTestProblems({
        unit: 'c5:none',
        subjectId: 's',
        date: '2026-12-18',
        topic: 'Poems',
        out: '1001',
      }).out,
    ).toBe('1 to 1000');
  });

  it('refuses a day that has passed, except the day a test already stands on', () => {
    const form = {
      unit: 'u',
      subjectId: 's',
      topic: 'Poems',
      out: '20',
      today: '2026-12-13',
    };
    expect(newTestProblems({ ...form, date: '2026-12-12' })).toEqual({
      date: 'That day has passed: choose today or a later day',
    });
    expect(newTestProblems({ ...form, date: '2026-12-13' })).toEqual({});
    expect(
      newTestProblems({ ...form, date: '2026-12-01', was: '2026-12-01' }),
    ).toEqual({});
  });

  it('marks above what the test is out of are refused; absent and blank are left alone', () => {
    const e = (marks: string, absent = false) => ({ marks, absent });
    expect(testMarksProblem(20, [e('18'), e('', true), e('')])).toBeNull();
    expect(testMarksProblem(20, [e('21')])).toBe('Marks are out of 20');
    expect(testMarksProblem(20, [e('25', true)])).toBeNull();
  });
});

describe('Add a class test screen', () => {
  const sent: { method: string; url: string; data?: unknown }[] = [];
  beforeEach(() => {
    sent.length = 0;
    authedApi.defaults.adapter = async config => {
      const url = String(config.url);
      sent.push({
        method: String(config.method),
        url,
        data: config.data ? JSON.parse(String(config.data)) : undefined,
      });
      const data =
        url === '/classroom/tests/all'
          ? {
              items: [],
              classes: [
                {
                  classId: 'c5',
                  sectionId: null,
                  label: 'Class 5',
                  subjects: [{ id: 'eng', name: 'English' }],
                },
              ],
            }
          : { id: 't9' };
      return {
        status: 200,
        statusText: '',
        headers: {},
        config,
        data: { success: true, data },
      };
    };
  });

  it('asks only for the day, the topic and the marks when there is one class and one subject, and sends the test', async () => {
    const queries = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    let screen!: ReactTestRenderer.ReactTestRenderer;
    const onBack = jest.fn();
    await act(async () => {
      screen = ReactTestRenderer.create(
        <QueryClientProvider client={queries}>
          <AddClassTestScreen onBack={onBack} />
        </QueryClientProvider>,
      );
    });
    for (let i = 0; i < 6; i += 1) {
      await act(async () => {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
      });
    }
    const text = screen.root
      .findAllByType(Text)
      .map(n => [n.props.children].flat().join(''))
      .join('\n');
    expect(text).not.toContain('Class *');
    expect(text).not.toContain('Subject *');
    expect(text).toContain('Topic *');
    const inputs = screen.root.findAllByType(TextInput);
    const topic = inputs.find(i => i.props.placeholder === 'Fractions')!;
    const out = inputs.find(i => i.props.placeholder === '20')!;
    await act(async () => topic.props.onChangeText('Decimals'));
    await act(async () => out.props.onChangeText('25'));
    const add = screen.root
      .findAll(
        n =>
          n.props.accessibilityLabel === 'Add test' &&
          typeof n.props.onPress === 'function',
      )
      .at(0)!;
    await act(async () => add.props.onPress());
    for (let i = 0; i < 6; i += 1) {
      await act(async () => {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
      });
    }
    const post = sent.find(c => c.method === 'post');
    expect(post?.url).toBe('/classroom/tests');
    expect(post?.data).toMatchObject({
      classId: 'c5',
      sectionId: null,
      subjectId: 'eng',
      topic: 'Decimals',
      maxMarks: 25,
    });
    expect(onBack).toHaveBeenCalled();
  });
});

describe('Class test marks screen', () => {
  const sent: { method: string; url: string; data?: unknown }[] = [];
  const sheet = (canWrite: boolean, date: string) => ({
    id: 't1',
    subjectName: 'English',
    topic: 'Poems',
    date,
    maxMarks: 20,
    label: 'Class 5',
    canWrite,
    marked: 0,
    average: null,
    students: [
      {
        id: 'a',
        name: 'Asha Verma',
        admissionNumber: 'A1',
        rollNumber: 1,
        marks: null,
        absent: false,
      },
      {
        id: 'k',
        name: 'Kabir Rao',
        admissionNumber: 'A2',
        rollNumber: 2,
        marks: null,
        absent: false,
      },
    ],
  });
  let served = sheet(true, '2020-01-01');

  beforeEach(() => {
    sent.length = 0;
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      buttons?.find(b => b.text === 'Save')?.onPress?.();
    });
    authedApi.defaults.adapter = async config => {
      sent.push({
        method: String(config.method),
        url: String(config.url),
        data: config.data ? JSON.parse(String(config.data)) : undefined,
      });
      return {
        status: 200,
        statusText: '',
        headers: {},
        config,
        data: { success: true, data: served },
      };
    };
  });

  async function openTest() {
    const queries = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    let screen!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      screen = ReactTestRenderer.create(
        <QueryClientProvider client={queries}>
          <ClassTestMarksScreen
            id="t1"
            title="English: Poems"
            onBack={jest.fn()}
            onChange={jest.fn()}
          />
        </QueryClientProvider>,
      );
    });
    for (let i = 0; i < 6; i += 1) {
      await act(async () => {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
      });
    }
    return screen;
  }
  const boxOf = (s: ReactTestRenderer.ReactTestRenderer, name: string) =>
    s.root.find(
      n =>
        n.props.accessibilityLabel === `Marks of ${name}` &&
        n.props.onChangeText,
    );

  it('the test teacher enters each child’s marks (or absent) and saves them', async () => {
    served = sheet(true, '2020-01-01');
    const screen = await openTest();
    await act(async () => boxOf(screen, 'Asha Verma').props.onChangeText('18'));
    const absent = screen.root.find(
      n =>
        n.props.accessibilityLabel === 'Kabir Rao was absent' &&
        n.props.onPress,
    );
    await act(async () => absent.props.onPress());
    const save = screen.root.findAll(
      n =>
        n.props.accessibilityLabel === 'Save marks' &&
        typeof n.props.onPress === 'function',
    )[0];
    const question = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      buttons?.find(b => b.text === 'Yes, save')?.onPress?.();
    });
    await act(async () => save.props.onPress());
    await act(async () => {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    });
    question.mockRestore();
    const put = sent.find(c => c.method === 'put');
    expect(put?.url).toBe('/classroom/tests/t1/marks');
    expect(put?.data).toEqual({
      marks: [
        { studentId: 'a', marks: 18, absent: false },
        { studentId: 'k', marks: null, absent: true },
      ],
    });
  });

  it('another subject’s teacher only reads: no Save, and the boxes are shut', async () => {
    served = sheet(false, '2020-01-01');
    const screen = await openTest();
    expect(boxOf(screen, 'Asha Verma').props.editable).toBe(false);
    expect(
      screen.root.findAll(n => n.props.accessibilityLabel === 'Save marks'),
    ).toHaveLength(0);
  });

  it('before the test day the boxes are shut even for its teacher', async () => {
    served = sheet(true, '2999-01-01');
    const screen = await openTest();
    expect(boxOf(screen, 'Asha Verma').props.editable).toBe(false);
    expect(
      screen.root.findAll(n => n.props.accessibilityLabel === 'Save marks'),
    ).toHaveLength(0);
  });
});

describe('Changing a class test', () => {
  const sent: { method: string; url: string; data?: unknown }[] = [];
  let marked = 0;
  beforeEach(() => {
    sent.length = 0;
    marked = 0;
    authedApi.defaults.adapter = async config => {
      const url = String(config.url);
      sent.push({
        method: String(config.method),
        url,
        data: config.data ? JSON.parse(String(config.data)) : undefined,
      });
      const data =
        url === '/classroom/tests/all'
          ? { items: [], classes: [] }
          : {
              id: 't1',
              subjectName: 'English',
              topic: 'Poems',
              date: '2020-01-01',
              maxMarks: 20,
              label: 'Class 5',
              canWrite: true,
              marked,
              average: null,
              students: [],
            };
      return {
        status: 200,
        statusText: '',
        headers: {},
        config,
        data: { success: true, data },
      };
    };
  });

  const settled = async () => {
    for (let i = 0; i < 6; i += 1) {
      await act(async () => {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
      });
    }
  };
  async function show(node: React.ReactElement) {
    const queries = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    let screen!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      screen = ReactTestRenderer.create(
        <QueryClientProvider client={queries}>{node}</QueryClientProvider>,
      );
    });
    await settled();
    return screen;
  }
  const button = (s: ReactTestRenderer.ReactTestRenderer, label: string) =>
    s.root.findAll(
      n =>
        n.props.accessibilityLabel === label &&
        typeof n.props.onPress === 'function',
    );
  const marksScreen = (onChange = jest.fn()) => (
    <ClassTestMarksScreen
      id="t1"
      title="English: Poems"
      onBack={jest.fn()}
      onChange={onChange}
    />
  );

  it('a test without marks can be changed or taken away', async () => {
    const onChange = jest.fn();
    const screen = await show(marksScreen(onChange));
    expect(button(screen, 'Take away this test').length).toBeGreaterThan(0);
    await act(async () =>
      button(screen, 'Change this test')[0].props.onPress(),
    );
    expect(onChange).toHaveBeenCalled();
  });

  it('a test with marks can be changed but not taken away', async () => {
    marked = 1;
    const screen = await show(marksScreen());
    expect(button(screen, 'Take away this test')).toHaveLength(0);
    expect(button(screen, 'Change this test').length).toBeGreaterThan(0);
  });

  it('the form opens filled in and saves the day, the topic and the marks', async () => {
    const onBack = jest.fn();
    const screen = await show(
      <AddClassTestScreen testId="t1" onBack={onBack} />,
    );
    const inputs = screen.root.findAllByType(TextInput);
    const topic = inputs.find(i => i.props.placeholder === 'Fractions')!;
    expect(topic.props.value).toBe('Poems');
    expect(inputs.find(i => i.props.placeholder === '20')!.props.value).toBe(
      '20',
    );
    await act(async () => topic.props.onChangeText('Letters'));
    await act(async () => button(screen, 'Save')[0].props.onPress());
    await settled();
    const patch = sent.find(c => c.method === 'patch');
    expect(patch?.url).toBe('/classroom/tests/t1');
    expect(patch?.data).toEqual({
      date: '2020-01-01',
      topic: 'Letters',
      maxMarks: 20,
    });
    expect(onBack).toHaveBeenCalled();
  });
});

describe('A day without school (2026-12-13)', () => {
  const today = todayInIndia();
  let sheet: Record<string, unknown> = {};
  beforeEach(() => {
    sheet = {};
    authedApi.defaults.adapter = async config => {
      const url = String(config.url);
      const data =
        url === '/classroom/tests/all'
          ? {
              items: [],
              classes: [
                {
                  classId: 'c5',
                  sectionId: null,
                  label: 'Class 5',
                  subjects: [{ id: 'eng', name: 'English' }],
                },
              ],
            }
          : url === '/classroom/days-off'
          ? {
              items: [
                { date: today, reason: 'Sunday' },
                { date: addDays(today, 1), reason: 'Founders Day' },
              ],
            }
          : sheet;
      return {
        status: 200,
        statusText: '',
        headers: {},
        config,
        data: { success: true, data },
      };
    };
  });

  const show = async (node: React.ReactElement) => {
    const queries = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    let screen!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      screen = ReactTestRenderer.create(
        <QueryClientProvider client={queries}>{node}</QueryClientProvider>,
      );
    });
    for (let i = 0; i < 8; i += 1) {
      await act(async () => {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
      });
    }
    return screen;
  };
  const shownText = (s: ReactTestRenderer.ReactTestRenderer) =>
    s.root
      .findAllByType(Text)
      .map(n => [n.props.children].flat().join(''))
      .join('\n');

  it('is refused in the form; the day a test already stands on may stay', () => {
    const form = {
      unit: 'u',
      subjectId: 's',
      date: '2030-01-05',
      topic: 'Poems',
      out: '10',
      today: '2030-01-01',
      off: 'Weekly off',
    };
    expect(newTestProblems(form).date).toBe(
      'No school that day (Weekly off): choose another day',
    );
    expect(newTestProblems({ ...form, was: '2030-01-05' }).date).toBeUndefined();
  });

  it('a new test starts on the next school day', async () => {
    const screen = await show(<AddClassTestScreen onBack={jest.fn()} />);
    const day = addDays(today, 2);
    const box = (part: string) =>
      screen.root
        .findAllByType(TextInput)
        .find(i => i.props.accessibilityLabel === `Test day * ${part}`)!.props
        .value;
    expect([box('year'), box('month'), box('day')].join('-')).toBe(day);
  });

  it('a holiday declared since is said in the list and on the test; marks of a child who left still hold it', async () => {
    const row = {
      id: 't1',
      classId: 'c5',
      sectionId: null,
      label: 'Class 5',
      subjectName: 'English',
      topic: 'Poems',
      date: '2030-01-10',
      maxMarks: 20,
      marked: 0,
      children: 1,
      average: null,
      by: 'Dev Patel',
      holiday: 'Heavy rain',
    };
    expect(classTestSections([row], '2030-01-01')[0].rows[0].sub).toContain(
      'Holiday: Heavy rain',
    );
    expect(
      classTestState(
        { date: '2020-01-01', marked: 0, hasMarks: true },
        '2030-01-01',
      ),
    ).toBe('in');

    sheet = {
      ...row,
      date: '2020-01-01',
      canWrite: true,
      hasMarks: true,
      students: [],
    };
    const screen = await show(
      <ClassTestMarksScreen
        id="t1"
        title="English: Poems"
        onBack={jest.fn()}
        onChange={jest.fn()}
      />,
    );
    expect(shownText(screen)).toContain('Holiday: Heavy rain');
    expect(
      screen.root.findAll(
        n => n.props.accessibilityLabel === 'Take away this test',
      ),
    ).toHaveLength(0);
  });
});

describe('A day with an event or an exam, and marks that change twice (2026-12-18)', () => {
  const today = todayInIndia();
  const eventDay = addDays(today, 3);
  const sent: { method: string; url: string; params?: unknown; data?: unknown }[] =
    [];
  let sheet: Record<string, unknown> = {};

  const child = (id: string, name: string, marks: number | null) => ({
    id,
    name,
    admissionNumber: id.toUpperCase(),
    rollNumber: 1,
    marks,
    absent: false,
  });
  const held = (over: Record<string, unknown>, marks: (number | null)[]) => ({
    id: 't1',
    subjectName: 'English',
    topic: 'Poems',
    date: '2020-01-01',
    maxMarks: 20,
    label: 'Class 5',
    canWrite: true,
    marked: marks.filter(m => m !== null).length,
    average: null,
    students: [child('a', 'Asha Verma', marks[0]), child('k', 'Kabir Rao', marks[1])],
    ...over,
  });

  beforeEach(() => {
    sent.length = 0;
    sheet = {};
    authedApi.defaults.adapter = async config => {
      const url = String(config.url);
      sent.push({
        method: String(config.method),
        url,
        params: config.params,
        data: config.data ? JSON.parse(String(config.data)) : undefined,
      });
      const data =
        url === '/classroom/tests/all'
          ? {
              items: [],
              classes: [
                {
                  classId: 'c5',
                  sectionId: null,
                  label: 'Class 5',
                  subjects: [{ id: 'eng', name: 'English' }],
                },
              ],
            }
          : url === '/classroom/days-off'
          ? {
              items: [
                {
                  date: eventDay,
                  reason: 'Sports Day',
                  message: '19 Dec has Sports Day',
                },
              ],
            }
          : sheet;
      return {
        status: 200,
        statusText: '',
        headers: {},
        config,
        data: { success: true, data },
      };
    };
  });

  const settled = async () => {
    for (let i = 0; i < 8; i += 1) {
      await act(async () => {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
      });
    }
  };
  const show = async (node: React.ReactElement) => {
    const queries = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    let screen!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      screen = ReactTestRenderer.create(
        <QueryClientProvider client={queries}>{node}</QueryClientProvider>,
      );
    });
    await settled();
    return screen;
  };
  const shownText = (s: ReactTestRenderer.ReactTestRenderer) =>
    s.root
      .findAllByType(Text)
      .map(n => [n.props.children].flat().join(''))
      .join('\n');
  const button = (s: ReactTestRenderer.ReactTestRenderer, label: string) =>
    s.root.findAll(
      n =>
        n.props.accessibilityLabel === label &&
        typeof n.props.onPress === 'function',
    );
  const boxOf = (s: ReactTestRenderer.ReactTestRenderer, name: string) =>
    s.root.find(
      n =>
        n.props.accessibilityLabel === `Marks of ${name}` &&
        n.props.onChangeText,
    );
  const marksScreen = () => (
    <ClassTestMarksScreen
      id="t1"
      title="English: Poems"
      onBack={jest.fn()}
      onChange={jest.fn()}
    />
  );

  it('says an event or an exam day in the words the server gives, with the old line when it gives none', () => {
    const form = {
      unit: 'u',
      subjectId: 's',
      date: '2030-01-05',
      topic: 'Poems',
      out: '10',
      today: '2030-01-01',
      off: 'Sports Day',
    };
    expect(
      newTestProblems({ ...form, offWords: '5 Jan has Sports Day' }).date,
    ).toBe('5 Jan has Sports Day: choose another day');
    expect(newTestProblems(form).date).toBe(
      'No school that day (Sports Day): choose another day',
    );
    expect(
      newTestProblems({ ...form, offWords: '5 Jan has Sports Day', was: '2030-01-05' })
        .date,
    ).toBeUndefined();
  });

  it('asks for the days a test may not stand on, and refuses one in the server’s words', async () => {
    const screen = await show(<AddClassTestScreen onBack={jest.fn()} />);
    expect(
      sent.some(
        c =>
          c.url === '/classroom/days-off' &&
          JSON.stringify(c.params) === JSON.stringify({ classId: 'c5', for: 'test' }),
      ),
    ).toBe(true);
    const field = screen.root.findAll(
      n => n.props.label === 'Test day *' && typeof n.props.onChange === 'function',
    )[0];
    await act(async () => field.props.onChange(eventDay));
    const inputs = screen.root.findAllByType(TextInput);
    await act(async () =>
      inputs.find(i => i.props.placeholder === 'Fractions')!.props.onChangeText('Decimals'),
    );
    await act(async () =>
      inputs.find(i => i.props.placeholder === '20')!.props.onChangeText('25'),
    );
    await act(async () => button(screen, 'Add test')[0].props.onPress());
    await settled();
    expect(shownText(screen)).toContain('19 Dec has Sports Day: choose another day');
    expect(sent.filter(c => c.method === 'post')).toHaveLength(0);
  });

  it('marks in are open for 15 minutes, with the record of their changes, and there is no Change this test', async () => {
    const till = new Date(Date.now() + 5 * 60_000).toISOString();
    const line = (from: string | null, to: string, at: string) => ({ from, to, at, by: 'Meena Singh', role: 'teacher' });
    sheet = held({ canMark: true, detailsOpen: false }, [15, 12]);
    sheet.students = (sheet.students as object[]).map((c, i) => ({
      ...c,
      locked: false,
      changeableUntil: till,
      history: i === 0 ? [line(null, '14 / 20', '2026-12-06T05:02:00.000Z'), line('14 / 20', '15 / 20', '2026-12-06T05:10:00.000Z')] : [],
    }));
    const screen = await show(marksScreen());
    expect(shownText(screen)).toContain('Change till ');
    expect(boxOf(screen, 'Asha Verma').props.editable).toBe(true);
    await act(async () => button(screen, 'Changed once: marks of Asha Verma')[0].props.onPress());
    for (const part of ['Entered 14 / 20', '14 / 20 → 15 / 20', '6 Dec, 10:40 am by Meena Singh']) expect(shownText(screen)).toContain(part);
    expect(button(screen, 'Change this test')).toHaveLength(0);
    sheet = held({ detailsOpen: true }, [null, null]);
    const again = await show(marksScreen());
    expect(shownText(again)).not.toContain('Change till');
    expect(button(again, 'Change this test').length).toBeGreaterThan(0);
  });

  it('Save asks first, then sends only the child whose mark was typed', async () => {
    sheet = held({ canMark: true, detailsOpen: false }, [15, 12]);
    const question = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      buttons?.find(b => b.text === 'Yes, save')?.onPress?.();
    });
    question.mockClear();
    const screen = await show(marksScreen());
    await act(async () => button(screen, 'Save marks')[0].props.onPress());
    expect(question).not.toHaveBeenCalled();
    await act(async () => boxOf(screen, 'Asha Verma').props.onChangeText('16'));
    await act(async () => button(screen, 'Save marks')[0].props.onPress());
    await settled();
    expect(question).toHaveBeenCalledWith('Are you sure?', expect.stringContaining('15 minutes'), expect.anything());
    expect(sent.find(c => c.method === 'put')?.data).toEqual({
      marks: [{ studentId: 'a', marks: 16, absent: false }],
    });
    question.mockRestore();
  });

  it('marks past their 15 minutes are shut and have a Request; a child with no mark yet can still be filled in', async () => {
    sheet = held({ canMark: true, detailsOpen: false }, [15, null]);
    sheet.students = (sheet.students as object[]).map((c, i) => ({ ...c, locked: i === 0 }));
    const screen = await show(marksScreen());
    expect(button(screen, 'Request to change the marks of Asha Verma').length).toBeGreaterThan(0);
    expect(boxOf(screen, 'Asha Verma').props.editable).toBe(false);
    expect(boxOf(screen, 'Kabir Rao').props.editable).toBe(true);
    const absentOf = (name: string) =>
      screen.root.find(
        n => n.props.accessibilityLabel === `${name} was absent` && n.props.onPress,
      );
    expect(absentOf('Asha Verma').props.disabled).toBe(true);
    expect(absentOf('Kabir Rao').props.disabled).toBe(false);
  });
});
