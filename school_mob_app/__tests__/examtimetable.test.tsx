/** An exam's time table on its own screen: the days in order, each paper with subject, classes and time; Back returns. */
import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { examDays, examSummary } from '@/features/exams/timetableModel';
import { ExamTimetableScreen } from '@/features/exams/ui/ExamTimetableScreen';

const paper = (id: string, subject: string, date: string, start: string, end: string, classes: { id?: string; name: string; order: number }[], extra = {}) => ({
  id,
  subject: { name: subject },
  date,
  startTime: start,
  endTime: end,
  classes,
  ...extra,
});

describe('examDays', () => {
  it('puts the days in date order and each day’s papers in time order, with the classes in the school’s order', () => {
    const days = examDays([
      paper('p3', 'Maths', '2026-12-04', '11:30', '12:30', [{ name: 'Class 6', order: 6 }, { name: 'Class 5', order: 5 }]),
      paper('p1', 'English', '2026-12-03', '09:00', '10:00', [{ name: 'Class 5', order: 5 }]),
      paper('p2', 'Hindi', '2026-12-04', '09:00', '10:00', [{ name: 'Class 5', order: 5 }], { holiday: 'Fair', maxMarks: 50 }),
    ]);
    expect(days.map(d => d.date)).toEqual(['2026-12-03', '2026-12-04']);
    expect(days[1].papers.map(p => p.subject)).toEqual(['Hindi', 'Maths']);
    expect(days[1].papers[1].classes).toBe('Class 5, Class 6');
    expect(days[0].papers[0].time).toBe('9:00 AM – 10:00 AM');
    expect(days[1].papers[0].more).toBe('50 marks · holiday: Fair');
    expect(examSummary(days)).toBe('3 papers · 2 days');
    expect(examSummary([])).toBe('Time table not made yet');
  });
});

describe('examDays, a paper for each class', () => {
  it('one line for a subject written at the same time and marks by several classes, in the school’s class order; a different time stays apart', () => {
    const days = examDays([
      paper('a2', 'English', '2026-12-14', '09:00', '10:00', [{ name: 'Nursery', order: 2 }], { maxMarks: 25 }),
      paper('a1', 'English', '2026-12-14', '09:00', '10:00', [{ name: 'Pre-Nursery', order: 1 }], { maxMarks: 25 }),
      paper('a3', 'English', '2026-12-14', '09:00', '11:00', [{ name: 'Class 1', order: 3 }], { maxMarks: 50 }),
    ]);
    expect(days).toHaveLength(1);
    expect(days[0].papers.map(p => [p.classes, p.time, p.more])).toEqual([
      ['Pre-Nursery, Nursery', '9:00 AM – 10:00 AM', '25 marks'],
      ['Class 1', '9:00 AM – 11:00 AM', '50 marks'],
    ]);
  });
});

let tree: ReactTestRenderer.ReactTestRenderer;
let client: QueryClient;
const asked: string[] = [];
let detail: unknown;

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

async function open(onBack = jest.fn(), teacher = false) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => {
    tree = ReactTestRenderer.create(
      <QueryClientProvider client={client}>
        <ExamTimetableScreen id="e1" title="Half Yearly" sub="Half yearly" teacher={teacher} onBack={onBack} />
      </QueryClientProvider>,
    );
  });
  await settle();
}

beforeEach(() => {
  asked.length = 0;
  authedApi.defaults.adapter = async config => {
    asked.push(String(config.url));
    return { status: 200, statusText: '', headers: {}, config, data: { success: true, data: detail } };
  };
  useSession.setState({ user: { id: 'me', name: 'Anuj', role: 'school_admin', tenantId: 's1' } as AuthUser });
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

const labelled = (label: string) => tree.root.find(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function');

describe('ExamTimetableScreen', () => {
  it('has a button for every class with a paper, the first one open: a tap shows that class only, All classes the whole school', async () => {
    const five = { id: 'c5', name: 'Class 5', order: 5 };
    const six = { id: 'c6', name: 'Class 6', order: 6 };
    detail = {
      papers: [
        paper('p2', 'Maths', '2026-12-04', '09:00', '11:00', [six]),
        paper('p1', 'English', '2026-12-03', '09:00', '11:00', [five, six]),
        paper('p3', 'Hindi', '2026-12-05', '09:00', '11:00', [five]),
      ],
    };
    await open();
    expect(labelled('Class 5').props.accessibilityState).toEqual({ selected: true });
    expect(words().indexOf('Class 5')).toBeLessThan(words().indexOf('Class 6'));
    expect(words()).toContain('Hindi');
    expect(words()).not.toContain('Maths');
    expect(words()).toContain('2 papers · 2 days');
    // The button above says the class: the cards do not repeat it.
    expect(words()).not.toContain('Class 5, Class 6');

    await act(async () => labelled('Class 6').props.onPress());
    expect(words()).toContain('Maths');
    expect(words()).not.toContain('Hindi');

    await act(async () => labelled('All classes').props.onPress());
    for (const word of ['English', 'Maths', 'Hindi', 'Class 5, Class 6', '3 papers · 3 days']) expect(words()).toContain(word);
    expect(asked).toEqual(['/exams/e1']);
  });

  it('has no buttons when only one class writes the exam', async () => {
    detail = { papers: [paper('p1', 'English', '2026-12-03', '09:00', '11:00', [{ id: 'c5', name: 'Class 5', order: 5 }])] };
    await open();
    expect(words()).not.toContain('All classes');
    expect(words()).toContain('Class 5');
  });

  it('reads the exam once and shows each day with its papers', async () => {
    detail = {
      reportBefore: 15,
      note: 'Bring a pen',
      papers: [
        paper('p2', 'Maths', '2026-12-04', '09:00', '11:00', [{ name: 'Class 5', order: 5 }, { name: 'Class 6', order: 6 }]),
        paper('p1', 'English', '2026-12-03', '09:00', '11:00', [{ name: 'Class 5', order: 5 }]),
      ],
    };
    await open();
    expect(asked).toEqual(['/exams/e1']);
    await act(async () => labelled('All classes').props.onPress());
    const text = words();
    expect(text).toContain('Half Yearly');
    expect(text).toContain('2 papers · 2 days');
    expect(text).toContain('Come 15 minutes before · Bring a pen');
    expect(text).toContain('English');
    expect(text).toContain('Class 5, Class 6');
    expect(text).toContain('9:00 AM – 11:00 AM');
    expect(text.indexOf('English')).toBeLessThan(text.indexOf('Maths'));
  });

  it('keeps a long topic off the card: a Topic button opens it in a window, and Close puts it away', async () => {
    detail = {
      papers: [
        paper('p1', 'Economics', '2027-02-23', '09:00', '12:00', [{ id: 'c1', name: 'Class 1', order: 1 }], {
          topic: 'Demand, supply, money, banking',
          chapters: [{ classId: 'c1', text: 'Ch 1 to 4' }],
          maxMarks: 100,
        }),
        paper('p2', 'Science', '2027-03-01', '09:00', '12:00', [{ name: 'Class 1', order: 1 }]),
      ],
    };
    await open();
    expect(words()).toContain('100 marks');
    expect(words()).not.toContain('Demand, supply');
    expect(words()).not.toContain('Ch 1 to 4');
    const buttons = (label: string) => tree.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function');
    // Only a paper with something to read has the button.
    expect(buttons('Syllabus of Science')).toHaveLength(0);
    await act(async () => buttons('Syllabus of Economics')[0].props.onPress());
    expect(words()).toContain('Demand, supply, money, banking');
    expect(words()).toContain('Syllabus: Ch 1 to 4');
    await act(async () => buttons('Close')[0].props.onPress());
    expect(words()).not.toContain('Demand, supply');
  });

  it('a teacher reads the whole exam through the teacher route, not the office one', async () => {
    detail = { exam: { papers: [paper('p1', 'English', '2026-12-03', '09:00', '11:00', [{ name: 'Class 5', order: 5 }])] } };
    await open(jest.fn(), true);
    expect(asked).toEqual(['/exams/teacher']);
    expect(words()).toContain('English');
  });

  it('says so when the time table is not made yet', async () => {
    detail = { papers: [] };
    await open();
    expect(words()).toContain('The time table is not made yet.');
  });

  it('Back returns to the list', async () => {
    detail = { papers: [] };
    const back = jest.fn();
    await open(back);
    const button = tree.root.find(n => n.props.accessibilityLabel === 'Back' && typeof n.props.onPress === 'function');
    await act(async () => button.props.onPress());
    expect(back).toHaveBeenCalled();
  });
});
