/** My leave: a teacher or staff member applies, sees the school's answer, and takes a leave back. */
import React from 'react';
import { Alert, Text, TextInput } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { addDays, todayInIndia } from '@/core/utils/dates';
import { MyLeaveScreen } from '@/features/leave/ui/MyLeaveScreen';

const leave = (id: string, over: object) => ({
  id,
  kind: 'teacher',
  personId: 'p',
  name: 'Poonam Jain',
  roleLabel: 'Teacher',
  fromDate: '2026-12-10',
  toDate: '2026-12-11',
  days: 2,
  reason: 'Family function',
  status: 'pending',
  note: null,
  decidedBy: null,
  decidedAt: null,
  createdAt: '2026-12-05T10:00:00Z',
  canCancel: true,
  ...over,
});

let items = [
  leave('l1', {}),
  leave('l2', {
    fromDate: '2026-11-02',
    toDate: '2026-11-02',
    days: 1,
    status: 'declined',
    note: 'Exams that week',
    decidedBy: { name: 'Meena Singh', role: 'principal' },
    decidedAt: '2026-11-01T05:00:00Z',
    reason: 'Trip',
    canCancel: false,
  }),
];
const asked: { method: string; url: string; body: unknown }[] = [];

function serve() {
  authedApi.defaults.adapter = async config => {
    const url = String(config.url);
    const method = String(config.method);
    const body = config.data ? JSON.parse(String(config.data)) : undefined;
    asked.push({ method, url, body });
    let data: unknown = { items };
    if (method === 'post' && url === '/attendance/leaves/mine') {
      data = leave('l3', {
        fromDate: body.fromDate,
        toDate: body.toDate ?? body.fromDate,
        days: 1,
        reason: body.reason,
      });
      items = [data as (typeof items)[0], ...items];
    } else if (method === 'post' && url.endsWith('/cancel')) {
      data = leave('l1', { status: 'cancelled', canCancel: false });
    }
    return {
      status: 200,
      statusText: '',
      headers: {},
      config,
      data: { success: true, data },
    };
  };
}

let client: QueryClient;
let tree: ReactTestRenderer.ReactTestRenderer;

const settle = async () => {
  for (let i = 0; i < 5; i += 1) {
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
  const target = tree.root
    .findAll(
      node =>
        node.props.accessibilityLabel === label &&
        typeof node.props.onPress === 'function',
    )
    .at(-1);
  if (!target) {
    throw new Error(`no button "${label}"`);
  }
  await act(async () => target.props.onPress());
  await settle();
};

beforeEach(async () => {
  asked.length = 0;
  items = [
    leave('l1', {}),
    leave('l2', {
      fromDate: '2026-11-02',
      toDate: '2026-11-02',
      days: 1,
      status: 'declined',
      note: 'Exams that week',
      decidedBy: { name: 'Meena Singh', role: 'principal' },
      decidedAt: '2026-11-01T05:00:00Z',
      reason: 'Trip',
      canCancel: false,
    }),
  ];
  serve();
  useSession.setState({
    user: {
      id: 'u',
      name: 'Poonam',
      role: 'teacher',
      tenantId: 's1',
    } as AuthUser,
  });
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  await act(async () => {
    tree = ReactTestRenderer.create(
      <QueryClientProvider client={client}>
        <MyLeaveScreen />
      </QueryClientProvider>,
    );
  });
  await settle();
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

it('lists the applications with the school’s answer', () => {
  const text = words();
  expect(text).toContain('10 Dec – 11 Dec · 2 days');
  expect(text).toContain('Family function');
  expect(text).toContain('Pending');
  expect(text).toContain('Declined by Meena Singh: Exams that week');
});

it('applies for one day, from today, with a reason', async () => {
  // Needs a reason first.
  await press('Apply for leave');
  expect(asked.some(a => a.method === 'post')).toBe(false);
  expect(words()).toContain('Write why you need the leave');

  const box = tree.root.findByType(TextInput);
  await act(async () => box.props.onChangeText('Fever'));
  await press('Apply for leave');
  const post = asked.find(a => a.method === 'post');
  expect(post?.body).toEqual({
    fromDate: todayInIndia(),
    toDate: null,
    reason: 'Fever',
  });
});

it('applies for several days', async () => {
  await press('Last day: next day');
  const box = tree.root.findByType(TextInput);
  await act(async () => box.props.onChangeText('Wedding'));
  await press('Apply for leave');
  const post = asked.find(a => a.method === 'post');
  expect(post?.body).toEqual({
    fromDate: todayInIndia(),
    toDate: addDays(todayInIndia(), 1),
    reason: 'Wedding',
  });
});

it('takes back a waiting leave', async () => {
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
    buttons?.find(b => b.text === 'Yes, take it back')?.onPress?.();
  });
  await press('Take it back');
  expect(asked.some(a => a.url === '/attendance/leaves/mine/l1/cancel')).toBe(
    true,
  );
  // A leave that was answered has no such button.
  expect(
    tree.root.findAll(
      n =>
        n.props.accessibilityLabel === 'Take it back' &&
        typeof n.props.onPress === 'function',
    ).length,
  ).toBe(1);
});

it('takes a half day only with why and the management team tick', async () => {
  await press('Half day today');
  await press('Submit half day');
  expect(asked.some(a => a.method === 'post')).toBe(false);
  expect(words()).toContain('Write why you are taking a half day');
  const box = tree.root.findAllByType(TextInput).find(n => n.props.accessibilityLabel === 'Why are you taking a half day?')!;
  await act(async () => box.props.onChangeText('Doctor visit'));
  await press('Submit half day');
  expect(asked.some(a => a.method === 'post')).toBe(false);
  expect(words()).toContain('Tick that you have told the management team');
  await press('I have told the management team');
  await press('Submit half day');
  expect(asked.find(a => a.method === 'post')).toMatchObject({
    url: '/attendance/teachers/me/half-day',
    body: { reason: 'Doctor visit', told: true },
  });
});
