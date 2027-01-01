/**
 * A class teacher's report cards on My class (2026-12-17, the owner: "saare teachers ke marks aa jaye to Preview ka button aaye; class teacher publish
 * kare tabhi parent ko apne bache ke marks dikhe"): a row under the exam says what still waits, then opens every child's card and offers Publish
 * (or Take back) once every mark is in.
 */
import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import type { ReportState } from '@/features/exams/model';
import { reportSection, schoolResults } from '@/features/pages/defs/exams';
import { PageViewScreen } from '@/features/pages/ui/PageViewScreen';
import { ReportCardsScreen } from '@/features/exams/ui/ReportCardsScreen';

const mockNavigate = jest.fn();
jest.mock('@/navigation/routes', () => ({
  useRootNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));

const READY: ReportState = { ready: true, waiting: [], canPublish: true, published: null };
const WAITING: ReportState = { ready: false, waiting: [{ subject: 'Maths', left: 2 }, { subject: 'English', left: 1 }], canPublish: true, published: null };
const PUBLISHED: ReportState = { ...READY, published: { at: '2026-12-17T08:30:00.000Z', by: 'Meena Singh' } };

const klass = (report?: ReportState) => ({
  classId: 'c5',
  sectionId: null,
  label: 'Class 5',
  report,
  papers: [{ id: 'p1', subject: { name: 'English' }, date: '2026-12-10', held: true, marked: 1, takers: 1, teachers: ['Dev Sharma'], enteredBy: ['Dev Sharma'] }],
  students: [{ id: 'a', name: 'Asha Verma', rollNumber: 1, results: [{ marks: 40, absent: false, outOf: 50 }], total: 40, outOf: 50, percent: 80 }],
});
const reportOf = (report: ReportState) => reportSection([klass(report)], 'e1')[0].rows[0];

describe('the report cards row', () => {
  it('says which subjects still wait for marks, and opens nothing and offers nothing yet', () => {
    const row = reportOf(WAITING);
    expect(row).toMatchObject({ title: 'Class 5', tag: 'Waiting', tone: 'amber', sub: 'Marks still to come: Maths (2 left), English (1 left)' });
    expect(row.reportCards).toBeUndefined();
    expect(row.under).toEqual([]);
  });

  it('opens every child’s card and offers Publish once every mark is in', () => {
    const row = reportOf(READY);
    expect(row).toMatchObject({ tag: 'Ready', sub: 'All marks are in', reportCards: { examId: 'e1', classId: 'c5', sectionId: null, label: 'Class 5' } });
    expect(row.under?.map(a => [a.label, a.own])).toEqual([['Publish', true]]);
  });

  it('says who published it and when, and offers Take back instead', () => {
    const row = reportOf(PUBLISHED);
    expect(row).toMatchObject({ tag: 'Published', tone: 'green' });
    expect(row.sub).toContain('by Meena Singh');
    expect(row.under?.map(a => a.label)).toEqual(['Take back']);
  });

  it('says the day in India time: a class published at 1 am on 18 Dec reads 18 Dec, not 17 Dec', () => {
    // 19:30 UTC on 17 Dec is 1:00 am on 18 Dec in India.
    const row = reportOf({ ...READY, published: { at: '2026-12-17T19:30:00.000Z', by: 'Meena Singh' } });
    expect(row.sub).toBe('Published 18 Dec 2026 · by Meena Singh');
  });

  it('still says what waits when a published class is no longer complete, and keeps Take back', () => {
    // A child joined after it was published: the class is live for the parents but the new child has no marks.
    const row = reportOf({ ...PUBLISHED, ready: false, waiting: [{ subject: 'English', left: 1 }] });
    expect(row).toMatchObject({ tag: 'Published', tone: 'amber' });
    expect(row.sub).toContain('Published 17 Dec 2026');
    expect(row.sub).toContain('Marks still to come: English (1 left)');
    expect(row.under?.map(a => a.label)).toEqual(['Take back']);
  });

  it('lets a helper teacher open the cards but not publish', () => {
    const row = reportOf({ ...READY, canPublish: false });
    expect(row.reportCards).toBeDefined();
    expect(row.under).toEqual([]);
  });

  it('is not there for a server that does not send the state', () => {
    expect(reportSection([klass(undefined)], 'e1')).toEqual([]);
  });

  it('asks first, and Publish and Take back send the class and the exam to the server', async () => {
    const asked: { method: string; url: string; data: unknown }[] = [];
    authedApi.defaults.adapter = async config => {
      asked.push({ method: String(config.method), url: String(config.url), data: config.data ? JSON.parse(String(config.data)) : undefined });
      return { status: 200, statusText: '', headers: {}, config, data: { success: true, data: READY } };
    };
    const publish = reportOf(READY).under![0].ask!();
    const spec = await publish;
    expect(spec.title).toBe('Publish the report cards of Class 5?');
    expect(spec.note).toContain('The school checks them and then sends them to the parent app');
    expect(asked).toEqual([]);
    await spec.send({ text: {}, lines: [] } as never);
    expect(asked).toEqual([{ method: 'post', url: '/exams/e1/publish', data: { classId: 'c5', sectionId: null } }]);

    asked.length = 0;
    const back = await reportOf(PUBLISHED).under![0].ask!();
    expect(back.title).toBe('Take back the report cards of Class 5?');
    await back.send({ text: {}, lines: [] } as never);
    expect(asked).toEqual([{ method: 'post', url: '/exams/e1/unpublish', data: { classId: 'c5', sectionId: null } }]);
  });
});

describe('the Class result page of a class teacher', () => {
  let tree: ReactTestRenderer.ReactTestRenderer;
  const words = () =>
    tree.root
      .findAllByType(Text)
      .map(node => [node.props.children].flat().join(''))
      .join('\n');
  const settle = async () => {
    for (let i = 0; i < 6; i += 1) {
      await act(async () => {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
      });
    }
  };

  async function open(report: ReportState) {
    authedApi.defaults.adapter = async config => {
      const url = String(config.url);
      const data =
        url === '/exams/teacher'
          ? { items: [{ id: 'e1', name: 'Half Yearly', typeLabel: 'Half yearly', startDate: '2026-12-01', endDate: '2026-12-10', status: 'running', paperCount: 1, classCount: 1, note: null }], exam: null }
          : url === '/exams/teacher/results'
          ? { exam: { id: 'e1', name: 'Half Yearly' }, sheets: [], heldClasses: 1 }
          : url === '/exams/teacher/class-results'
          ? { exam: { id: 'e1', name: 'Half Yearly' }, classes: [klass(report)] }
          : { items: [] };
      return { status: 200, statusText: '', headers: {}, config, data: { success: true, data } };
    };
    useSession.setState({ user: { id: 'me', name: 'Meena', role: 'teacher', tenantId: 's1' } as AuthUser });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    await act(async () => {
      tree = ReactTestRenderer.create(
        <QueryClientProvider client={client}>
          <PageViewScreen title="Class result" />
        </QueryClientProvider>,
      );
    });
    await settle();
  }

  afterEach(async () => {
    await act(async () => tree?.unmount());
  });

  it('shows the row with Publish for the class teacher, who needs no school permission', async () => {
    await open(READY);
    expect(words()).toContain('Report cards');
    expect(words()).toContain('All marks are in');
    const publish = tree.root.findAll(n => n.props.title === 'Publish' && typeof n.props.onPress === 'function');
    expect(publish.length).toBeGreaterThan(0);
  });

  it('opens the cards on their own screen when the row is pressed', async () => {
    mockNavigate.mockClear();
    await open(READY);
    const row = tree.root.findAll(n => n.props.title === 'Class 5' && typeof n.props.onPress === 'function').at(0);
    await act(async () => row?.props.onPress());
    expect(mockNavigate).toHaveBeenCalledWith('ReportCards', { examId: 'e1', classId: 'c5', sectionId: null, label: 'Class 5' });
  });

  it('has no report cards and no Publish while marks are missing', async () => {
    await open(WAITING);
    expect(words()).toContain('English');
    expect(words()).not.toContain('Report cards');
    expect(tree.root.findAll(n => n.props.title === 'Publish' && typeof n.props.onPress === 'function')).toHaveLength(0);
  });
});

describe('the class teacher\u2019s remark on the cards screen', () => {
  let tree: ReactTestRenderer.ReactTestRenderer;
  let asked: { method: string; url: string; data: unknown }[];
  const words = () =>
    tree.root
      .findAllByType(Text)
      .map(node => [node.props.children].flat().join(''))
      .join('\n');
  const settle = async () => {
    for (let i = 0; i < 6; i += 1) {
      await act(async () => {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
      });
    }
  };
  const card = (id: string, name: string, remark: string | null = null) => ({
    school: { name: 'Sunrise Public School', address: null },
    year: { name: '2026-2027' },
    exam: { name: 'Half Yearly' },
    student: { id, name, admissionNumber: 'A1', rollNumber: 1, className: 'Class 5', sectionName: null, sectionCount: 0 },
    subjects: [{ subject: 'English', marks: 40, outOf: 50, absent: false, grade: 'B1', passed: true }],
    totals: { marks: 40, outOf: 50, percent: 80, grade: 'B1', result: 'pass' },
    attendance: { present: 80, days: 100, percent: 80 },
    classTeacher: 'Meena Singh',
    rank: null,
    remark,
    principalName: null,
  });
  const boxes = () => tree.root.findAll(n => n.props.accessibilityLabel === 'Class teacher\u2019s remark' && typeof n.props.onChangeText === 'function');
  const saveButtons = () => tree.root.findAll(n => n.props.title === 'Save remark' && typeof n.props.onPress === 'function');

  async function open(report: ReportState, over: { refuse?: boolean; first?: string | null } = {}) {
    asked = [];
    authedApi.defaults.adapter = async config => {
      const data = config.data ? JSON.parse(String(config.data)) : undefined;
      asked.push({ method: String(config.method), url: String(config.url), data });
      if (String(config.method) === 'put' && over.refuse) {
        const response = { status: 403, statusText: '', headers: {}, config, data: { success: false, message: 'Only the class teacher writes the remark.', code: 'NOT_CLASS_TEACHER' } };
        throw Object.assign(new Error('403'), { isAxiosError: true, response, config });
      }
      const answer =
        String(config.method) === 'put'
          ? { remark: data.remark || null }
          : { report, canRemark: report.canPublish && !report.published, items: [card('a', 'Asha Verma', over.first ?? null), card('k', 'Kabir Rao')] };
      return { status: 200, statusText: '', headers: {}, config, data: { success: true, data: answer } };
    };
    useSession.setState({ user: { id: 'me', name: 'Meena', role: 'teacher', tenantId: 's1' } as AuthUser });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    await act(async () => {
      tree = ReactTestRenderer.create(
        <QueryClientProvider client={client}>
          <ReportCardsScreen examId="e1" classId="c5" sectionId={null} label="Class 5" onBack={() => {}} />
        </QueryClientProvider>,
      );
    });
    await settle();
  }

  afterEach(async () => {
    await act(async () => tree?.unmount());
  });

  it('puts a remark box under each child\u2019s card, saves it for that child, and shows it on the card without reading the cards again', async () => {
    await open(READY);
    expect(boxes().length).toBeGreaterThan(0);
    expect(saveButtons().at(0)?.props.disabled).toBe(true);
    await act(async () => boxes().at(0)?.props.onChangeText('Worked hard this term'));
    expect(saveButtons().at(0)?.props.disabled).toBeFalsy();
    await act(async () => saveButtons().at(0)?.props.onPress());
    await settle();
    expect(asked.filter(a => a.method === 'put')).toEqual([
      { method: 'put', url: '/exams/e1/remarks', data: { classId: 'c5', sectionId: null, studentId: 'a', remark: 'Worked hard this term' } },
    ]);
    expect(words()).toContain('Worked hard this term');
    expect(asked.filter(a => a.method === 'get')).toHaveLength(1);
  });

  it('takes a remark away when it is written empty', async () => {
    await open(READY, { first: 'Old line' });
    expect(words()).toContain('Old line');
    await act(async () => boxes().at(0)?.props.onChangeText(''));
    await act(async () => saveButtons().at(0)?.props.onPress());
    await settle();
    expect(asked.find(a => a.method === 'put')?.data).toMatchObject({ studentId: 'a', remark: '' });
    expect(words()).not.toContain('Old line');
  });

  it('is not offered to a helper teacher, who only reads', async () => {
    await open({ ...READY, canPublish: false });
    expect(boxes()).toHaveLength(0);
    expect(saveButtons()).toHaveLength(0);
    expect(words()).toContain('Asha Verma');
  });

  it('says the server\u2019s reason when saving is refused, and keeps what was typed', async () => {
    await open(READY, { refuse: true });
    await act(async () => boxes().at(0)?.props.onChangeText('Nice'));
    await act(async () => saveButtons().at(0)?.props.onPress());
    await settle();
    expect(words()).toContain('Only the class teacher writes the remark.');
    expect(boxes().at(0)?.props.value).toBe('Nice');
  });
});

describe('the school\u2019s report cards on School results', () => {
  const summary = (report?: ReportState, over: object = {}) => ({
    classId: 'c5',
    sectionId: null,
    label: 'Class 5',
    students: 2,
    subjects: 2,
    done: 1,
    average: 64,
    highest: 87,
    report,
    ...over,
  });
  const sent: { method: string; url: string; data: unknown }[] = [];
  beforeAll(() => useSession.setState({ user: { id: 'adm', name: 'Anita', role: 'school_admin', tenantId: 's1' } as AuthUser }));
  async function sectionsOf(...classes: object[]) {
    sent.length = 0;
    authedApi.defaults.adapter = async config => {
      sent.push({ method: String(config.method), url: String(config.url), data: config.data ? JSON.parse(String(config.data)) : undefined });
      return { status: 200, statusText: '', headers: {}, config, data: { success: true, data: { classes } } };
    };
    return (await schoolResults.load({ choice: 'e1' } as never)).sections;
  }

  it('adds a Report cards section with a row per class, after the classes themselves', async () => {
    const sections = await sectionsOf(summary(READY), summary(WAITING, { classId: 'c1', label: 'Class 1', students: 1 }));
    expect(sections[0].rows.map(r => r.title)).toEqual(['Class 5', 'Class 1']);
    expect(sections[1].title).toBe('Report cards');
    expect(sections[1].rows.map(r => [r.title, r.tag])).toEqual([['Class 5', 'Ready'], ['Class 1', 'Waiting']]);
  });

  it('opens the cards and offers sending for a class whose marks are all in, with no Publish beside it: sending publishes the class too (2027-01-01)', async () => {
    const row = (await sectionsOf(summary(READY)))[1].rows[0];
    expect(row.reportCards).toEqual({ examId: 'e1', classId: 'c5', sectionId: null, label: 'Class 5' });
    expect(row.sendToParents).toEqual({ examId: 'e1', classId: 'c5', sectionId: null, label: 'Class 5' });
    expect(row.under).toEqual([]);
  });

  it('says what still waits, and opens and offers nothing, while marks are missing', async () => {
    const row = (await sectionsOf(summary(WAITING)))[1].rows[0];
    expect(row).toMatchObject({ tag: 'Waiting', sub: 'Marks still to come: Maths (2 left), English (1 left)' });
    expect(row.reportCards).toBeUndefined();
    expect(row.under).toEqual([]);
  });

  it('offers Take back for a published class, and only reading to a staff member who is not the school', async () => {
    const published = (await sectionsOf(summary(PUBLISHED)))[1].rows[0];
    expect(published).toMatchObject({ tag: 'Published', tone: 'green' });
    expect(published.under?.map(a => a.label)).toEqual(['Take back']);
    const reader = (await sectionsOf(summary({ ...READY, canPublish: false })))[1].rows[0];
    expect(reader.reportCards).toBeDefined();
    expect(reader.under).toEqual([]);
  });

  it('leaves out a class with no children, and a server that does not send the state', async () => {
    const sections = await sectionsOf(summary(READY, { students: 0 }), summary(undefined, { classId: 'c1', label: 'Class 1' }));
    expect(sections).toHaveLength(1);
  });

  it('takes the class back after asking', async () => {
    const row = (await sectionsOf(summary(PUBLISHED)))[1].rows[0];
    sent.length = 0;
    const spec = await row.under![0].ask!();
    expect(spec.title).toBe('Take back the report cards of Class 5?');
    expect(sent).toEqual([]);
    await spec.send({ text: {}, lines: [] } as never);
    expect(sent).toEqual([{ method: 'post', url: '/exams/e1/unpublish', data: { classId: 'c5', sectionId: null } }]);
  });
});
