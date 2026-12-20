/** Every signed-in page opens with the school's answers on it. */
import React from 'react';
import { AppState } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import App from '@/App';
import { todayInIndia } from '@/core/utils/dates';
import { runFreshInstallGuard } from '@/core/services/freshInstallGuard';
import { useSession } from '@/core/session/sessionStore';
import { tokenStorage } from '@/core/session/tokenStorage';
import {
  navigationRef,
  useTab,
  type RootStackParamList,
  type TabKey,
} from '@/navigation/routes';
import type { ChildExams, ReportCard } from '@/features/child/types';
import { ANSWERS, reportCard, serve, session } from './support/fakeServer';
import { screenText } from './support/screenText';

let tree: ReactTestRenderer.ReactTestRenderer;

const text = () => screenText(tree);
const settle = () =>
  act(async () => {
    await new Promise(done => setTimeout(done, 40));
  });

/** Lets answers arrive until the words are there: a busy computer is slow. */
const until = async (words: string) => {
  for (let i = 0; i < 100 && !text().includes(words); i += 1) {
    await settle();
  }
};

async function open() {
  // A new install clears the keychain: let that happen before signing in.
  await runFreshInstallGuard();
  await tokenStorage.writeTokens('access', 'refresh');
  useSession.setState({ status: 'loading' });
  await act(async () => {
    tree = ReactTestRenderer.create(<App />);
  });
  await settle();
}

async function go(page: keyof RootStackParamList, params?: object) {
  await act(async () => {
    (navigationRef.navigate as (p: string, o?: object) => void)(page, params);
  });
  await settle();
  await settle();
}

const tab = async (key: TabKey) => {
  await act(async () => useTab.getState().open(key));
  await settle();
};

beforeEach(() => serve());
afterEach(async () => {
  await act(async () => tree.unmount());
});

it('home: the child, today, fees to pay, the bus and what is coming', async () => {
  await open();
  for (const line of [
    'Asha Verma',
    'Present',
    'Fees to pay: ₹1,500',
    'Route 1',
    // The tile: its label breaks over two lines.
    'School\nbus',
    'English exam',
    'Hindi test',
  ]) {
    await until(line);
    expect(text()).toContain(line);
  }
});

it.each<[TabKey, string[]]>([
  ['attendance', ['This year', '92%']],
  ['diary', ['Maths', 'Circles and squares', 'Page 14', 'Chapter 2: Shapes']],
  ['exams', ['Half Yearly', 'Reach by 8:30 AM', 'Admit card', 'Syllabus']],
  ['more', ['Time table', 'School bus', 'Holidays & events', 'Sign out']],
])('tab %s', async (key, lines) => {
  await open();
  await tab(key);
  for (const line of lines) {
    await until(line);
    expect(text()).toContain(line);
  }
});

it.each<[keyof RootStackParamList, object | undefined, string[]]>([
  ['Timetable', undefined, ['English', 'Meena Sharma', 'Lunch', '9:00 AM']],
  ['Performance', undefined, ['Class test average', 'Maths', 'Half Yearly']],
  [
    'Bus',
    undefined,
    [
      'On the way',
      'MG Road',
      'Ramesh',
      'MP04 AB 1234',
      'Arera Colony → School',
      'Live bus location',
      'Bus details',
      'Route details',
      'Your stop',
      'School gate',
    ],
  ],
  ['Fees', undefined, ['Tuition fee', '₹1,25,000', 'RC-1']],
  ['Leave', undefined, ['Family function', 'Waiting', 'Apply leave']],
  ['Calendar', undefined, ['Founders Day', 'Holiday']],
  ['Notifications', undefined, ['Fees are due']],
  ['Profile', undefined, ['Meena Sharma', 'A-1', 'ID card', 'Sign out']],
  ['IdCard', undefined, ['Sunrise Public School', 'B+']],
  ['AdmitCard', { examId: 'e1' }, ['Bring this card.', 'English']],
  ['ReportCard', { examId: 'e1' }, ['75%', 'B1', 'Pass']],
])('page %s', async (page, params, lines) => {
  await open();
  await go(page, params);
  for (const line of lines) {
    await until(line);
    expect(text()).toContain(line);
  }
});

/** The Marks view of the Exams tab (a child's marks are theirs to see only once the class teacher has published the class: 2026-12-17). */
const showMarks = async () => {
  await tab('exams');
  const segment = tree.root
    .findAll(
      n =>
        n.props.accessibilityRole === 'tab' &&
        n.props.accessibilityLabel === 'Marks' &&
        typeof n.props.onPress === 'function',
    )
    .at(0);
  await act(async () => segment?.props.onPress());
  await settle();
};

it('marks: once the class teacher has published, the child\u2019s total, each subject and the Report card button are there', async () => {
  await open();
  await showMarks();
  for (const line of ['Half Yearly', '75%', '60 of 80', '60 / 80', 'Report card']) {
    await until(line);
    expect(text()).toContain(line);
  }
});

it('a grade the teacher gave is shown as the grade, on the marks and on the report card', async () => {
  const exams = ANSWERS['/parent/children/c1/exams'] as ChildExams;
  const card = ANSWERS['/parent/children/c1/report-card'] as ReportCard;
  const [exam] = exams.items;
  const given = { ...exam.papers[0], result: { marks: 42.5, absent: false, percent: 85, grade: 'A' } };
  const ok = (data: unknown) => () => ({ status: 200, body: { success: true, data } });
  serve({
    '/parent/children/c1/exams': ok({ ...exams, items: [{ ...exam, papers: [given] }] }),
    '/parent/children/c1/report-card': ok({
      ...card,
      subjects: [{ ...card.subjects[0], marks: 42.5, outOf: 50, given: 'A' }],
    }),
  });
  await open();
  await showMarks();
  await until('Grade A');
  expect(text()).toContain('Grade A');
  expect(text()).not.toContain('42.5');
  await go('ReportCard', { examId: 'e1' });
  await until('Grade A');
  expect(text()).not.toContain('42.5');
});

it('marks: before the class teacher publishes, there are no marks and no report card', async () => {
  serve({
    '/parent/children/c1/exams': () => ({
      status: 200,
      body: {
        success: true,
        data: {
          items: [
            {
              id: 'e1',
              name: 'Half Yearly',
              startDate: '2099-03-01',
              endDate: '2099-03-10',
              published: false,
              papers: [
                {
                  id: 'pa1',
                  subject: { id: 'sub1', name: 'English' },
                  date: '2099-03-01',
                  startTime: '09:00',
                  endTime: '12:00',
                  reportTime: '08:30',
                  topic: null,
                  chapters: null,
                  maxMarks: 80,
                  result: null,
                },
              ],
              summary: null,
              seat: { rollNumber: 7, room: '12' },
            },
          ],
        },
      },
    }),
  });
  await open();
  await showMarks();
  await until('No marks yet.');
  expect(text()).toContain('No marks yet.');
  expect(text()).not.toContain('Report card');
  expect(text()).not.toContain('75%');
});

it('leaves out what the school does not let parents see', async () => {
  serve({
    '/auth/me': () => ({
      status: 200,
      body: {
        success: true,
        data: {
          user: { ...session.user, permissions: ['child.attendance'] },
          tenant: session.tenant,
        },
      },
    }),
  });
  await open();
  expect(text()).not.toContain('Fees to pay');
  expect(text()).not.toContain('CW & HW');
  expect(text()).toContain('Attendance');
});

it('a child with no fees shows no zero amounts', async () => {
  serve({
    '/parent/children/c1/fees': () => ({
      status: 200,
      body: {
        success: true,
        data: {
          year: { id: 'y1', name: '2026-27' },
          years: [],
          lines: [],
          totals: { total: 0, discount: 0, paid: 0, due: 0, dueNow: 0 },
          payments: [],
        },
      },
    }),
  });
  await open();
  await go('Fees');
  await until('No fees yet.');
  expect(text()).toContain('No fees yet.');
  expect(text()).not.toContain('Total fee');
});

it('back in the app: a section the school switched off is gone without a restart', async () => {
  // Already a mock in the React Native preset: read its calls rather than replace it for the tests after.
  const added = jest.mocked(AppState.addEventListener);
  added.mockClear();
  await open();
  await until('Fees to pay: ₹1,500');
  expect(text()).toContain('Fees to pay: ₹1,500');

  const without = session.user.permissions.filter(p => p !== 'child.fees');
  serve({
    '/auth/me': () => ({
      status: 200,
      body: {
        success: true,
        data: {
          user: { ...session.user, permissions: without },
          tenant: session.tenant,
        },
      },
    }),
  });
  await act(async () =>
    added.mock.calls.forEach(([, listener]) => listener('active')),
  );
  for (let i = 0; i < 100 && text().includes('Fees to pay'); i += 1) {
    await settle();
  }
  expect(text()).not.toContain('Fees to pay');
});

it('report card: the result is awaited while marks are still to come', async () => {
  serve({
    '/parent/children/c1/report-card': () => ({
      status: 200,
      body: {
        success: true,
        data: {
          ...reportCard,
          totals: { ...reportCard.totals, result: 'awaited' },
        },
      },
    }),
  });
  await open();
  await go('ReportCard', { examId: 'e1' });
  await until('Awaited');
  expect(text()).toContain('Awaited');
  expect(text()).not.toContain('Fail');
});

it.each([
  [{ status: 'half_day', periods: 4, reason: 'Family work' }, ['Half day', '4 periods · Family work']],
  [{ status: 'late', reason: 'Traffic' }, ['Present · Late', 'Traffic']],
])('attendance: %j is said in words', async (mark, lines) => {
  const date = todayInIndia();
  const count = { present: 0, absent: 0, late: 0, half_day: 0, leave: 0, days: 1, percent: 100 };
  serve({
    '/parent/children/c1/attendance': () => ({
      status: 200,
      body: { success: true, data: { month: date.slice(0, 7), days: [{ date, ...mark }], monthTally: count, year: count } },
    }),
  });
  await open();
  await tab('attendance');
  for (const line of lines) {
    await until(line);
    expect(text()).toContain(line);
  }
});
