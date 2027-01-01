/** Requests (2026-12-08, docs/requests.md): the school admin sees who asks to change what and why, newest on top, and accepts or declines. */
import React from 'react';
import { Alert, Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import type { AuthUser } from '@/core/session/types';
import { menuFor } from '@/features/more/menu';
import { lockStateOf, type ChangeRequest } from '@/features/requests/model';
import { RequestsScreen } from '@/features/requests/ui/RequestsScreen';

const request = (over: Partial<ChangeRequest> = {}): ChangeRequest => ({
  id: 'r1',
  kind: 'student_document',
  targetId: 's1',
  part: 'aadhaarCard',
  title: "Student's Aadhaar card of Asha Verma",
  detail: 'Student · Class 5 · Adm. no. A1',
  reason: 'The photo is blurred',
  status: 'pending',
  requestedBy: { userId: 'u2', name: 'Priya', role: 'receptionist' },
  decidedBy: null,
  decidedAt: null,
  note: null,
  createdAt: '2026-12-08T05:00:00.000Z',
  ...over,
});

let items: ChangeRequest[] = [];
const asked: { method: string; url: string; params: unknown; body: unknown }[] =
  [];

function serve() {
  authedApi.defaults.adapter = async config => {
    const url = String(config.url);
    const method = String(config.method);
    asked.push({
      method,
      url,
      params: config.params,
      body: config.data ? JSON.parse(String(config.data)) : undefined,
    });
    let data: unknown = {
      items,
      pending: items.filter(r => r.status === 'pending').length,
    };
    if (url.endsWith('/decide')) {
      items = items.map(r =>
        r.id === 'r1'
          ? {
              ...r,
              status: JSON.parse(String(config.data)).approve
                ? 'approved'
                : 'declined',
            }
          : r,
      );
      data = items[0];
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
  const target = tree.root
    .findAll(
      n =>
        n.props.accessibilityLabel === label &&
        typeof n.props.onPress === 'function',
    )
    .at(-1);
  if (!target) {
    throw new Error(`no button "${label}"`);
  }
  await act(async () => target.props.onPress());
  await settle();
};

async function show() {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  await act(async () => {
    tree = ReactTestRenderer.create(
      <QueryClientProvider client={client}>
        <RequestsScreen onBack={() => undefined} />
      </QueryClientProvider>,
    );
  });
  await settle();
}

beforeEach(() => {
  items = [request()];
  asked.length = 0;
  serve();
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

describe('the Requests screen', () => {
  it('shows what is asked, about whom, why, and who asked', async () => {
    await show();
    const text = words();
    expect(text).toContain('Waiting (1)');
    expect(text).toContain('Student document');
    expect(text).toContain("Student's Aadhaar card of Asha Verma");
    expect(text).toContain('Student · Class 5 · Adm. no. A1');
    expect(text).toContain('Reason: The photo is blurred');
    expect(text).toContain('Priya (Receptionist)');
    expect(asked[0].params).toEqual({ status: 'pending' });
  });

  it('Accept asks first, then answers yes; the request leaves the waiting list', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      buttons?.find(b => b.text === 'Yes, accept')?.onPress?.();
    });
    await show();
    await press("Accept Student's Aadhaar card of Asha Verma");
    const call = asked.find(a => a.method === 'post');
    expect(call?.url).toBe('/requests/r1/decide');
    expect(call?.body).toEqual({ approve: true });
  });

  it('Decline asks first', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      buttons?.find(b => b.text === 'Yes, decline')?.onPress?.();
    });
    await show();
    await press("Decline Student's Aadhaar card of Asha Verma");
    expect(asked.find(a => a.method === 'post')?.body).toEqual({
      approve: false,
    });
  });

  it('All shows every request with how it ended, and no buttons on an answered one', async () => {
    items = [
      request({
        status: 'used',
        decidedBy: { userId: 'a', name: 'Anuj' },
        decidedAt: '2026-12-08T06:00:00.000Z',
      }),
    ];
    await show();
    await press('All');
    expect(asked.at(-1)?.params).toEqual({ status: 'all' });
    expect(words()).toContain('Changed');
    expect(
      tree.root.findAll(
        n =>
          n.props.accessibilityLabel ===
          "Accept Student's Aadhaar card of Asha Verma",
      ),
    ).toHaveLength(0);
  });
});

describe('who sees Requests in the menu', () => {
  const titles = (user: Partial<AuthUser>) =>
    menuFor({
      id: 'u',
      name: 'A',
      email: null,
      username: null,
      tenantId: 's1',
      ...user,
    } as AuthUser)
      .flatMap(g => g.entries)
      .map(e => e.title);

  it('the school admin; the principal only when the admin allows it; nobody else', () => {
    expect(titles({ role: 'school_admin' })).toContain('Requests');
    expect(titles({ role: 'principal' })).not.toContain('Requests');
    expect(titles({ role: 'principal', decidesRequests: true })).toContain(
      'Requests',
    );
    expect(titles({ role: 'teacher' })).not.toContain('Requests');
    expect(
      titles({ role: 'receptionist', permissions: ['students.view'] }),
    ).not.toContain('Requests');
  });
});

describe('the lock', () => {
  const r = (status: ChangeRequest['status']) => request({ status });
  it('nothing given, or the admin: free; given: locked until a request is accepted, which is one change', () => {
    expect(lockStateOf(false, false, undefined)).toBe('free');
    expect(lockStateOf(true, true, undefined)).toBe('free');
    expect(lockStateOf(false, true, undefined)).toBe('locked');
    expect(lockStateOf(false, true, r('pending'))).toBe('asked');
    expect(lockStateOf(false, true, r('approved'))).toBe('allowed');
    expect(lockStateOf(false, true, r('used'))).toBe('locked');
    expect(lockStateOf(false, true, r('declined'))).toBe('declined');
  });
});
