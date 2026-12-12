/** Whose papers have come: students, teachers and staff, each list for whoever may see that kind of person. */
import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { menuFor } from '@/features/more/menu';
import { papers } from '@/features/pages/defs/office';
import { PageViewScreen } from '@/features/pages/ui/PageViewScreen';

jest.mock('@/navigation/routes', () => ({
  useRootNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

const receptionist = (over: Partial<AuthUser> = {}): AuthUser => ({
  id: 'r1',
  name: 'Sunita',
  email: 's@example.com',
  username: null,
  role: 'receptionist',
  tenantId: 's1',
  permissions: ['students.view', 'teachers.view', 'staff.view', 'teachers.add'],
  ...over,
});

const answers: Record<string, unknown> = {
  '/documents/status/students': {
    items: [
      {
        id: 'a1',
        name: 'Asha Verma',
        sub: 'Class 5',
        received: 1,
        asked: 7,
        missing: ['Birth certificate', 'Parent’s Aadhaar card'],
      },
    ],
    hasMore: false,
    counts: { all: 3, complete: 2, missing: 1 },
  },
  '/documents/status/teachers': {
    items: [{ id: 't1', name: 'Meena Singh', sub: 'PGT', received: 16, asked: 17, missing: ['PAN card'] }],
    hasMore: false,
    counts: { all: 1, complete: 0, missing: 1 },
  },
};

let tree: ReactTestRenderer.ReactTestRenderer;
let client: QueryClient;
const asked: { url: string; params: Record<string, unknown> }[] = [];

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

async function open() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => {
    tree = ReactTestRenderer.create(
      <QueryClientProvider client={client}>
        <PageViewScreen title="Document status" />
      </QueryClientProvider>,
    );
  });
  await settle();
}

beforeEach(() => {
  asked.length = 0;
  authedApi.defaults.adapter = async config => {
    asked.push({ url: String(config.url), params: (config.params ?? {}) as Record<string, unknown> });
    return { status: 200, statusText: '', headers: {}, config, data: { success: true, data: answers[String(config.url)] } };
  };
  useSession.setState({ user: receptionist() });
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

describe('Document status', () => {
  it('opens on the students and shows who is still to bring what', async () => {
    await open();
    expect(asked.map(a => a.url)).toEqual(['/documents/status/students']);
    expect(asked[0].params).toMatchObject({ show: 'missing', page: 1 });
    const text = words();
    expect(text).toContain('Asha Verma');
    expect(text).toContain('1/7');
    expect(text).toContain('Papers to come');
    expect(text).not.toContain('Try again');
  });

  it('offers only the lists the person may see', async () => {
    useSession.setState({ user: receptionist({ permissions: ['teachers.view'] }) });
    const choices = await papers.choices!();
    expect(choices.map(c => c.id)).toEqual(['teachers']);
    useSession.setState({ user: receptionist() });
    expect((await papers.choices!()).map(c => c.id)).toEqual(['students', 'teachers', 'staff']);
  });

  it('the teachers’ list reads its own route and gives a Documents button', async () => {
    const view = await papers.load({ tab: 'missing', date: '', from: '', to: '', picked: {}, choice: 'teachers', page: 1 });
    expect(asked.map(a => a.url)).toEqual(['/documents/status/teachers']);
    const row = view.sections[0].rows[0];
    expect(row.details).toEqual([['Still to come', 'PAN card']]);
    expect(row.documents).toMatchObject({ base: '/staff/teachers/t1/documents', needs: ['teachers.add', 'teachers.edit'] });
  });

  it('is on the menu of a receptionist and of nobody who sees no one', () => {
    const titles = (u: AuthUser) => menuFor(u).flatMap(g => g.entries.map(e => e.title));
    expect(titles(receptionist())).toContain('Document status');
    expect(titles(receptionist({ permissions: ['calendar.view'] }))).not.toContain('Document status');
  });
});
