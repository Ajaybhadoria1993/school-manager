/** A teacher's home: the Attendance card is for a class teacher, and for a teacher a class's day was handed to (2026-12-18). */
import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { TeacherHome } from '@/features/home/ui/TeacherHome';

const mockOpenPage = jest.fn();
jest.mock('@/navigation/routes', () => ({
  useRootNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  openPage: (...args: unknown[]) => mockOpenPage(...args),
}));
jest.mock('@/features/home/ui/MyDayCard', () => ({ MyDayCard: () => null }));

let given: object[] = [];
let client: QueryClient;
let tree: ReactTestRenderer.ReactTestRenderer;

const words = () =>
  tree.root
    .findAllByType(Text)
    .map(node => [node.props.children].flat().join(''))
    .join('\n');

async function show(holdsClass = false) {
  useSession.setState({
    user: { id: 'u', name: 'Kiran Rao', email: null, username: null, role: 'teacher', tenantId: 's1', permissions: [], holdsClass } as unknown as AuthUser,
    tenant: { id: 's1', name: 'Sunrise', isActive: true, approvalStatus: 'approved' },
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => {
    tree = ReactTestRenderer.create(
      <QueryClientProvider client={client}>
        <TeacherHome onProfile={jest.fn()} onTimeTable={jest.fn()} onMore={jest.fn()} />
      </QueryClientProvider>,
    );
  });
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    });
  }
}

beforeEach(() => {
  given = [];
  mockOpenPage.mockClear();
  authedApi.defaults.adapter = async config => {
    const data = String(config.url) === '/classroom/my-class' ? { classes: [], open: null, given } : { items: [] };
    return { status: 200, statusText: '', headers: {}, config, data: { success: true, data } };
  };
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

it('a teacher handed a class today has the Attendance card, and it opens the class attendance', async () => {
  given = [{ classId: 'c1', sectionId: null, label: 'Class 1' }];
  await show();
  expect(words()).toContain('Attendance');
  const card = tree.root
    .findAll(n => n.props.accessibilityLabel === 'Attendance' && typeof n.props.onPress === 'function')
    .at(-1);
  await act(async () => card?.props.onPress());
  expect(mockOpenPage).toHaveBeenCalledWith(expect.anything(), 'Class attendance');
});

it('a teacher handed nothing and holding no class has no such card', async () => {
  await show();
  expect(words()).not.toContain('Attendance');
});
