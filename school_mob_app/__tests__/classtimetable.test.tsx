/** Class timetables: a class opens on its own screen with the week's periods, their times, subjects and teachers; Back returns. */
import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { PageViewScreen } from '@/features/pages/ui/PageViewScreen';
import { ClassTimetableScreen } from '@/features/timetable/ui/ClassTimetableScreen';

const mockNavigate = jest.fn();
jest.mock('@/navigation/routes', () => ({
  useRootNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));

const slot = (kind: string, label: string, start: string, end: string, period: number | null) => ({ kind, label, start, end, period });
const days = [1, 2, 3, 4, 5, 6, 7].map(d => ({
  day: d,
  name: ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][d],
  slots: [
    slot('period', 'Period 1', '08:30', '09:10', 1),
    slot('period', 'Period 2', '09:10', '09:50', 2),
    slot('lunch', 'Lunch', '09:50', '10:20', null),
    slot('period', 'Period 3', '10:20', '11:00', 3),
  ],
}));
const grid = {
  unit: { label: 'Class 5 - A' },
  status: 'published',
  classTeacher: { id: 't1', name: 'Nidhi Gupta' },
  days,
  cells: days.flatMap(d => [
    { day: d.day, period: 1, lessons: [{ subjectId: 's1', teacherId: null, room: null }] },
    { day: d.day, period: 2, lessons: [{ subjectId: 's2', teacherId: null, room: null }] },
  ]),
  allotments: [
    { subjectId: 's1', subjectName: 'English', teacherId: 't2', periodsPerWeek: 9 },
    { subjectId: 's2', subjectName: 'Mathematics', teacherId: 't3', periodsPerWeek: 10 },
  ],
  teachers: [
    { id: 't1', name: 'Nidhi Gupta' },
    { id: 't2', name: 'Hemant Soni' },
    { id: 't3', name: 'Jyoti Verma' },
  ],
};
const overview = {
  academicYear: { name: '2026-27' },
  summary: { units: 1, published: 1, draft: 0, none: 0 },
  units: [{ classId: 'c5', sectionId: 'sA', label: 'Class 5 - A', subjects: 2, filled: 2, total: 3, withoutTeacher: 0, status: 'published', errors: 0, warnings: 0 }],
};

const asked: { url: string; params: Record<string, unknown> }[] = [];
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

async function render(element: React.ReactElement) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => {
    tree = ReactTestRenderer.create(<QueryClientProvider client={client}>{element}</QueryClientProvider>);
  });
  await settle();
}

beforeEach(() => {
  asked.length = 0;
  mockNavigate.mockClear();
  authedApi.defaults.adapter = async config => {
    asked.push({ url: String(config.url), params: (config.params ?? {}) as Record<string, unknown> });
    return { status: 200, statusText: '', headers: {}, config, data: { success: true, data: config.url === '/timetable/grid' ? grid : overview } };
  };
  useSession.setState({ user: { id: 'me', name: 'Anuj', role: 'school_admin', tenantId: 's1' } as AuthUser });
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

describe('Class timetables list', () => {
  it('a class goes to its own screen, and the list does not open below', async () => {
    await render(<PageViewScreen title="Class timetables" />);
    const row = tree.root.findAll(n => n.props.title === 'Class 5 - A' && typeof n.props.onPress === 'function').at(0);
    await act(async () => row?.props.onPress());
    expect(mockNavigate).toHaveBeenCalledWith('ClassTimetable', { classId: 'c5', sectionId: 'sA', label: 'Class 5 - A' });
  });

  it('has no drafts: a class with a week is Made, and nothing says Published or Draft (2026-12-11)', async () => {
    await render(<PageViewScreen title="Class timetables" />);
    expect(words()).toContain('Made');
    expect(words()).not.toMatch(/Published|Draft/);
  });
});

describe('ClassTimetableScreen', () => {
  const open = (back = jest.fn()) => render(<ClassTimetableScreen classId="c5" sectionId="sA" label="Class 5 - A" onBack={back} />);

  it('reads the week once and shows the periods with time, subject and teacher', async () => {
    await open();
    // The week asked for is the week of the month the school is in (Weeks 2 to 4 may have a timetable of their own), and the screen says which.
    expect(asked.filter(a => a.url === '/timetable/grid')).toEqual([{ url: '/timetable/grid', params: { classId: 'c5', sectionId: 'sA', week: expect.any(Number) } }]);
    expect(words()).toMatch(/Week [1-4]/);
    const text = words();
    expect(text).toContain('Class teacher Nidhi Gupta');
    expect(text).toContain('P1');
    expect(text).toContain('English');
    expect(text).toContain('Hemant Soni');
    expect(text).toContain('8:30 AM');
    expect(text).toContain('9:10 AM');
    expect(text).toContain('Mathematics');
    expect(text).toContain('Lunch');
    // A period with no lesson is free.
    expect(text).toContain('Free period');
    expect(text).toContain('1 free');
    expect(text).not.toMatch(/Published|Draft/);
  });

  it('lists the subjects with their teachers and periods a week, and shows another day without asking again', async () => {
    await open();
    const text = words();
    expect(text).toContain('Subjects and teachers');
    expect(text).toContain('10 a week');
    expect(text).toContain('9 a week');
    // Each day's chip carries its date in this week ("Tue 8"), and the day's heading says it in full ("Tuesday, 8 Dec").
    const tuesday = tree.root.find(n => /^Tue \d+$/.test(String(n.props.accessibilityLabel)) && typeof n.props.onPress === 'function');
    await act(async () => tuesday.props.onPress());
    expect(words()).toMatch(/Tuesday, \d+ [A-Z][a-z]{2}/);
    expect(asked.filter(a => a.url === '/timetable/grid')).toHaveLength(1);
  });

  it("names the month and the dates of the week, and the arrows read the week before or after (2026-12-09)", async () => {
    await open();
    expect(words()).toMatch(/(January|February|March|April|May|June|July|August|September|October|November|December) \d{4}/);
    expect(words()).toMatch(/\d+ – \d+ [A-Z][a-z]{2}|\d+ [A-Z][a-z]{2} – \d+ [A-Z][a-z]{2}/);
    const before = words();
    const previous = tree.root.find(n => n.props.accessibilityLabel === "Previous week" && typeof n.props.onPress === "function");
    await act(async () => previous.props.onPress());
    await settle();
    expect(words()).not.toBe(before);
    expect(asked.filter(a => a.url === "/timetable/grid").length).toBeGreaterThanOrEqual(1);
    const back = tree.root.find(n => n.props.accessibilityLabel === "Go to this week" && typeof n.props.onPress === "function");
    await act(async () => back.props.onPress());
    await settle();
    expect(words()).toBe(before);
  });

  it("Back returns to the list", async () => {
    const back = jest.fn();
    await open(back);
    const button = tree.root.find(n => n.props.accessibilityLabel === 'Back' && typeof n.props.onPress === 'function');
    await act(async () => button.props.onPress());
    expect(back).toHaveBeenCalled();
  });
});
