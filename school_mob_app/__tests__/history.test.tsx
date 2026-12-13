/**
 * History on the phone (2026-12-08, owner: "mobile app par bhi, sab cover karo"): every page's header has History for whom the school lets
 * see it; it shows who changed what, their role, when, and each field as it was and as it became.
 */
import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NavigationContext, NavigationRouteContext } from '@react-navigation/native';
import { authedApi } from '@/core/network/apiClient';
import { staleForAreas } from '@/core/realtime/liveData';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser, UserRole } from '@/core/session/types';
import { can } from '@/core/utils/permissions';
import { historyScopeOf, fieldLabel } from '@/features/history/scope';
import { HistoryButton } from '@/features/history/ui/HistoryButton';
import { HistoryScreen } from '@/features/history/ui/HistoryScreen';

const STUDENT = '64b7f0c2a1b2c3d4e5f60718';
const now = new Date().toISOString();
const line = (id: string, over: object = {}) => ({
  id,
  at: now,
  by: { name: 'Asha Verma', role: 'school_admin', roleLabel: null },
  area: 'students',
  areaLabel: 'Students',
  did: "changed a student's details",
  detail: 'Nehal Jain',
  link: null,
  fields: [{ key: 'firstName', value: 'Nehal' }],
  changes: [{ model: 'Student', key: 'firstName', from: 'Neha', to: 'Nehal' }],
  ...over,
});

const asked: { url: string; params: Record<string, unknown> }[] = [];
function serve() {
  authedApi.defaults.adapter = async config => {
    const params = (config.params ?? {}) as Record<string, unknown>;
    asked.push({ url: String(config.url), params });
    const items = params.record
      ? [
          line('h2'),
          line('h1', {
            by: { name: 'Pooja Desk', role: 'receptionist', roleLabel: null },
            did: 'admitted a student',
            detail: 'Neha Jain',
            changes: [],
          }),
        ]
      : [line('h9', { did: 'changed the fee structure', area: 'fees', areaLabel: 'Fees', detail: null, changes: [], fields: [] })];
    return { status: 200, statusText: '', headers: {}, config, data: { success: true, data: { items, hasMore: false } } };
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
    .findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function')
    .at(0);
  if (!target) {
    throw new Error(`no button "${label}"`);
  }
  await act(async () => target.props.onPress());
  await settle();
};

const signIn = (role: UserRole, permissions?: string[]) =>
  useSession.setState({ user: { id: 'u', name: 'Asha', role, tenantId: 's1', ...(permissions ? { permissions } : {}) } as AuthUser });

beforeEach(() => {
  asked.length = 0;
  serve();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

describe('the History screen', () => {
  beforeEach(async () => {
    signIn('school_admin');
    await act(async () => {
      tree = ReactTestRenderer.create(
        <QueryClientProvider client={client}>
          <HistoryScreen scope={{ label: 'This student', record: STUDENT }} onBack={() => {}} />
        </QueryClientProvider>,
      );
    });
    await settle();
  });

  it("opens on the page's own record: who, their role, when, what", () => {
    expect(asked[0]).toMatchObject({ url: '/history', params: { record: STUDENT } });
    const text = words();
    expect(text).toContain('Pooja Desk');
    expect(text).toContain('Receptionist');
    expect(text).toContain('School Admin');
    expect(text).toContain('admitted a student');
    expect(text).toContain('TODAY');
  });

  it('Changes shows each field as it was and as it became', async () => {
    await press('Changes (1)');
    const text = words();
    expect(text).toContain('First name');
    expect(text).toContain('Neha');
    expect(text).toContain('Nehal');
  });

  it('Whole school asks for everything', async () => {
    await press('Whole school');
    expect(asked.at(-1)?.params.record).toBeUndefined();
    expect(words()).toContain('changed the fee structure');
  });
});

describe('the History button in every header', () => {
  const navigate = jest.fn();
  const draw = async (route: { name: string; params?: object }) => {
    await act(async () => {
      tree = ReactTestRenderer.create(
        <NavigationContext.Provider value={{ navigate } as never}>
          <NavigationRouteContext.Provider value={{ key: 'k', ...route } as never}>
            <HistoryButton />
          </NavigationRouteContext.Provider>
        </NavigationContext.Provider>,
      );
    });
  };
  const button = () => tree.root.findAll(n => n.props.accessibilityLabel === 'History' && typeof n.props.onPress === 'function');

  beforeEach(() => navigate.mockReset());

  it("opens the student's own history from a student's page", async () => {
    signIn('principal');
    await draw({ name: 'Student', params: { id: STUDENT } });
    await act(async () => button()[0].props.onPress());
    expect(navigate).toHaveBeenCalledWith('History', { label: 'This student', record: STUDENT });
  });

  it('the receptionist has it by default; a teacher does not', async () => {
    signIn('receptionist');
    await draw({ name: 'Students' });
    expect(button()).toHaveLength(1);
    await act(async () => tree.unmount());
    signIn('teacher');
    await draw({ name: 'Students' });
    expect(button()).toHaveLength(0);
  });

  it('a form that adds something new has none', async () => {
    signIn('school_admin');
    await draw({ name: 'AdmitStudent' });
    expect(button()).toHaveLength(0);
  });
});

describe('which saves a page shows', () => {
  it('one record, a list, or the whole school', () => {
    expect(historyScopeOf('StudentFees', { studentId: STUDENT })).toEqual({ label: 'This student', record: STUDENT });
    expect(historyScopeOf('Page', { title: 'Payroll' })).toEqual({ label: 'Payroll', areas: ['payroll'] });
    expect(historyScopeOf('Page', { title: 'My salary' })).toBeNull();
    expect(historyScopeOf('Page', { title: 'Settings' })).toEqual({ label: 'Whole school' });
    expect(historyScopeOf('PersonDocuments', { base: `/students/${STUDENT}/profile` })).toEqual({ label: 'This person', record: STUDENT });
    expect(historyScopeOf('Home')).toEqual({ label: 'Whole school' });
    expect(historyScopeOf('ChatThread')).toBeNull();
    expect(fieldLabel('address › city')).toBe('Address › city');
  });

  it('every save but a chat message makes an open History read again', () => {
    expect(staleForAreas(['transport'])).toContain('history');
    expect(staleForAreas(['chat'])).not.toContain('history');
  });

  it("history.view is on the receptionist's usual list", () => {
    expect(can({ id: 'u', name: 'S', role: 'receptionist', tenantId: 's1' } as AuthUser, 'history.view')).toBe(true);
  });
});

// 2026-12-08, owner: "mobile mein history / log ka ek option do, kisne kya kab kiya, mobile se bhi pata chal jaye".
describe('History in the More menu', () => {
  const { MoreScreen } = require('@/features/more/ui/MoreScreen');
  const navigate = jest.fn();
  const openMore = async () => {
    await act(async () => {
      tree = ReactTestRenderer.create(
        <QueryClientProvider client={client}>
          <NavigationContext.Provider value={{ navigate, addListener: () => () => {}, isFocused: () => true } as never}>
            <MoreScreen />
          </NavigationContext.Provider>
        </QueryClientProvider>,
      );
    });
    await settle();
  };
  beforeEach(() => navigate.mockReset());

  it('is a row for whom the school lets see it, and opens the whole school', async () => {
    signIn('receptionist', ['history.view']);
    await openMore();
    expect(words()).toContain('Who changed what, and when');
    const row = tree.root.findAll(n => n.props.title === 'History' && typeof n.props.onPress === 'function').at(0)!;
    await act(async () => row.props.onPress());
    expect(navigate).toHaveBeenCalledWith('History', { label: 'Whole school' });
  });

  it('is not there for a teacher', async () => {
    signIn('teacher', ['classwork.view']);
    await openMore();
    expect(words()).not.toContain('Who changed what, and when');
  });
});
