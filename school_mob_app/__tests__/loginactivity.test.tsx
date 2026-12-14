/** Login activity (docs/login-activity.md): the app says it is open once a minute, and the school admin reads everyone's use. */
import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser, UserRole } from '@/core/session/types';
import { PAGES } from '@/features/pages/registry';
import { BarChart } from '@/shared/ui/BarChart';
import { useActivityPing } from '@/navigation/useActivityPing';

const posted: { url: string; body: unknown }[] = [];

/** 24 hours, midnight first, with these minutes. */
const hoursWith = (used: Record<number, number>) =>
  Array.from({ length: 24 }, (_, h) => used[h] ?? 0);
const group = (minutes: number) => ({
  all: { minutes, people: 1 },
  teachers: { minutes, people: 1 },
  staff: { minutes: 0, people: 0 },
});
const context = (from: string, picked: Record<string, string | null> = {}) => ({
  tab: 'all',
  date: '2026-12-13',
  from,
  to: '2026-12-13',
  choice: null,
  page: 1,
  picked,
});

function signIn(role: UserRole) {
  useSession.setState({
    status: 'signedIn',
    user: { id: 'me', name: 'A B', role, tenantId: 's1' } as AuthUser,
  });
}

function Probe() {
  useActivityPing();
  return <Text>on</Text>;
}

beforeEach(() => {
  posted.length = 0;
  jest.useFakeTimers();
  authedApi.defaults.adapter = async config => {
    if (config.method === 'post') {
      posted.push({
        url: String(config.url),
        body: JSON.parse(String(config.data)),
      });
    }
    const data =
      config.url === '/login-activity'
        ? {
            summary: { total: 1, online: 0, used: 1, notUsed: 0 },
            hours: {
              all: hoursWith({ 9: 90, 10: 45 }),
              teachers: hoursWith({ 9: 90, 10: 45 }),
              staff: hoursWith({}),
            },
            trend: [
              { day: '2026-12-12', ...group(60) },
              { day: '2026-12-13', ...group(135) },
            ],
            people: [
              {
                id: 'u2',
                userId: 'u2',
                name: 'Poonam Jain',
                role: 'Teacher',
                isTeacher: true,
                isStaff: false,
                login: 'ready',
                online: false,
                lastSeenAt: '2026-12-13T05:00:00.000Z',
                lastLoginAt: '2026-12-13T03:35:00.000Z',
                minutes: 135,
                days: 1,
              },
            ],
          }
        : config.url === '/login-activity/u2'
        ? {
            hours: hoursWith({ 9: 45 }),
            days: [
              {
                day: '2026-12-13',
                firstAt: '2026-12-13T03:35:00.000Z',
                lastAt: '2026-12-13T05:00:00.000Z',
                minutes: 45,
                logins: [{ at: '2026-12-13T03:35:00.000Z', platform: 'app' }],
              },
            ],
          }
        : null;
    return {
      status: 200,
      statusText: '',
      headers: {},
      config,
      data: { success: true, data },
    };
  };
});

afterEach(() => jest.useRealTimers());

it('says the app is open at once and each minute, for a teacher', async () => {
  signIn('teacher');
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = ReactTestRenderer.create(<Probe />);
  });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(2 * 60_000);
  });
  expect(posted).toHaveLength(3);
  expect(posted[0]).toEqual({
    url: '/login-activity/ping',
    body: { platform: 'app' },
  });
  await act(async () => tree.unmount());
});

it('says nothing for the school admin', async () => {
  signIn('school_admin');
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = ReactTestRenderer.create(<Probe />);
  });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(3 * 60_000);
  });
  expect(posted).toHaveLength(0);
  await act(async () => tree.unmount());
});

it('lists each person with the time used and its bar, under the figures and the time of day', async () => {
  const view = await PAGES['Login activity'].load(context('2026-12-13'));
  const [row] = view.sections[0].rows;
  expect(row).toMatchObject({ title: 'Poonam Jain', tag: '2 h 15 min', bar: 1 });
  expect(row.details).toEqual([
    ['Active time', '2 h 15 min'],
    ['Days used', '1'],
    ['Last login', '13 Dec, 9:05 AM'],
  ]);
  expect(view.stats?.map(f => [f.label, f.value])).toEqual([
    ['Online now', 0],
    ['Used the software', '1 of 1'],
    ['Did not use it', 0],
    ['Average time', '2 h 15 min'],
  ]);
  expect(view.charts?.map(c => c.title)).toEqual(['Time of day']);
  expect(view.charts?.[0].bars).toContainEqual(
    expect.objectContaining({
      label: '9 AM to 10 AM',
      text: '1 h 30 min',
    }),
  );

  const week = await PAGES['Login activity'].load(context('2026-12-12'));
  expect(week.charts?.map(c => c.title)).toEqual(['Day by day', 'Time of day']);
});

it('shows one person’s charts and days when the row is opened', async () => {
  const view = await PAGES['Login activity'].load(context('2026-12-13'));
  const opened = await view.sections[0].rows[0].lazy!.load();
  if (Array.isArray(opened)) {
    throw new Error('No charts');
  }
  expect(opened.charts.map(c => c.title)).toEqual(['Day by day', 'Time of day']);
  expect(opened.charts[0].bars).toHaveLength(30);
  expect(opened.lines).toEqual([
    ['13 Dec', '9:05 AM to 10:30 AM · 45 min\nSigned in 9:05 AM (App)'],
  ]);
});

it('says a bar’s time when it is tapped', async () => {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <BarChart
        title="Time of day"
        bars={[
          { key: '9', label: '9 AM to 10 AM', tick: '9 AM', value: 90, text: '1 h 30 min' },
        ]}
      />,
    );
  });
  const words = () =>
    tree.root
      .findAllByType(Text)
      .map(node => [node.props.children].flat().join(''))
      .join('\n');
  expect(words()).toContain('Highest 1 h 30 min');
  const bar = tree.root.find(
    node =>
      node.props.accessibilityLabel === '9 AM to 10 AM: 1 h 30 min' &&
      typeof node.props.onPress === 'function',
  );
  await act(async () => bar.props.onPress());
  expect(words()).toContain('9 AM to 10 AM · 1 h 30 min');
  await act(async () => tree.unmount());
});

it('lists everyone A to Z unless another order is picked', async () => {
  const person = (id: string, name: string, minutes: number) => ({
    id,
    userId: id,
    name,
    role: 'Teacher',
    isTeacher: true,
    isStaff: false,
    login: 'ready',
    online: false,
    lastSeenAt: null,
    lastLoginAt: null,
    minutes,
    days: 1,
  });
  authedApi.defaults.adapter = async config => ({
    status: 200,
    statusText: '',
    headers: {},
    config,
    data: {
      success: true,
      data: {
        summary: { total: 2, online: 0, used: 2, notUsed: 0 },
        hours: { all: hoursWith({}), teachers: hoursWith({}), staff: hoursWith({}) },
        trend: [],
        people: [person('u1', 'Zoya Ali', 90), person('u2', 'amit Rao', 5)],
      },
    },
  });
  const page = PAGES['Login activity'];
  expect(page.picks!('all')[0].all).toBe('Name A to Z');
  const view = await page.load(context('2026-12-13'));
  expect(view.sections[0].rows.map(r => r.title)).toEqual(['amit Rao', 'Zoya Ali']);
});
