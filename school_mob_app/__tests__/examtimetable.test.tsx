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

const paper = (id: string, subject: string, date: string, start: string, end: string, classes: { name: string; order: number }[], extra = {}) => ({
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

describe('ExamTimetableScreen', () => {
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
    const text = words();
    expect(text).toContain('Half Yearly');
    expect(text).toContain('2 papers · 2 days');
    expect(text).toContain('Come 15 minutes before · Bring a pen');
    expect(text).toContain('English');
    expect(text).toContain('Class 5, Class 6');
    expect(text).toContain('9:00 AM – 11:00 AM');
    expect(text.indexOf('English')).toBeLessThan(text.indexOf('Maths'));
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
