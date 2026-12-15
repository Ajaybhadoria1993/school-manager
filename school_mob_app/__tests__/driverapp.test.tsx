/** The driver's app (2026-12-15): a staff member whose post is Driver sees the trip and little else; the school and the bus are named on the home. */
import React from 'react';
import { NativeModules, Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { appKindOf, isDriver } from '@/core/utils/permissions';
import { DriverHome } from '@/features/home/ui/DriverHome';
import { menuFor } from '@/features/more/menu';
import { tabsFor } from '@/navigation/tabs';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/features/home/ui/MyDayCard', () => ({ MyDayCard: () => null }));
jest.mock('@/navigation/routes', () => ({
  useRootNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  openPage: jest.fn(),
}));

const person = (over: Partial<AuthUser> = {}): AuthUser =>
  ({ id: 'me', name: 'Hemant', email: 'hemant@mailinator.com', username: null, role: 'staff', roleLabel: 'Driver', tenantId: 's1', permissions: ['calendar.view'], ...over }) as AuthUser;

const BUS = {
  id: 'v1',
  number: 'BUS 1',
  registrationNumber: 'MP33 MB 5521',
  routes: ['Arera Colony to School'],
  plan: [{ name: 'Arera Colony to School', from: 'Arera Colony', to: 'School', morningStart: '07:10', afternoonStart: '14:30', stops: [{ name: 'Arera Colony', pickupTime: '07:10', dropTime: '14:40' }, { name: 'Shahpura', pickupTime: '07:25', dropTime: null }, { name: 'School gate', pickupTime: '07:50', dropTime: null }] }],
  driver: { name: 'Hemant', mobile: '9234234324' },
  students: 12,
  speedLimitKmph: 40,
  position: null,
  from: null,
};

describe('who is a driver', () => {
  it('is a staff member whose post is Driver, nobody else', () => {
    expect(isDriver(person())).toBe(true);
    expect(isDriver(person({ roleLabel: 'Librarian' }))).toBe(false);
    expect(isDriver(person({ role: 'teacher' }))).toBe(false);
  });

  it('gets Home, Calendar and More on the bottom bar, and none of My leave, letters, documents, salary in More', () => {
    const u = person();
    expect(tabsFor(appKindOf(u), u).map(t => t.label)).toEqual(['Home', 'Calendar', 'More']);
    const titles = menuFor(u).flatMap(g => g.entries.map(e => e.title));
    for (const gone of ['My leave', 'My letters', 'My documents', 'My salary']) {
      expect(titles).not.toContain(gone);
    }
    // Another staff post keeps its own pages.
    const librarian = person({ roleLabel: 'Librarian' });
    expect(menuFor(librarian).flatMap(g => g.entries.map(e => e.title))).toContain('My leave');
    expect(tabsFor(appKindOf(librarian), librarian).map(t => t.label)).toContain('Leave');
  });
});

describe('the driver’s home', () => {
  let tree: ReactTestRenderer.ReactTestRenderer;
  let client: QueryClient;
  const words = () =>
    tree.root
      .findAllByType(Text)
      .map(node => [node.props.children].flat().join(''))
      .join('\n');

  beforeEach(() => {
    NativeModules.TripTracker = {
      start: jest.fn(async () => undefined),
      stop: jest.fn(async () => undefined),
      status: jest.fn(async () => ({ running: false, sent: 0, lastSentAt: 0, speedKmph: null, problem: null })),
      locationOn: jest.fn(async () => true),
      openBatterySettings: jest.fn(async () => undefined),
    };
    authedApi.defaults.adapter = async config => {
      const url = String(config.url);
      const data = url === '/transport/my-trip' ? { isDriver: true, message: null, vehicles: [BUS], givenAway: [], drivers: [], running: null } : { items: [], unread: 0 };
      return { status: 200, statusText: '', headers: {}, config, data: { success: true, data } };
    };
  });
  afterEach(async () => {
    await act(async () => tree?.unmount());
    client?.clear();
  });

  it('names the school and the bus, the route with its stops and times, and offers Start trip, with no leave, letters or salary', async () => {
    useSession.setState({ user: person(), tenant: { id: 's1', name: 'Sunrise Public School', isActive: true, approvalStatus: 'approved' } });
    client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    await act(async () => {
      tree = ReactTestRenderer.create(
        <QueryClientProvider client={client}>
          <DriverHome onProfile={jest.fn()} />
        </QueryClientProvider>,
      );
    });
    for (let i = 0; i < 8; i += 1) {
      await act(async () => {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
      });
    }
    const text = words();
    expect(text).toContain('Sunrise Public School');
    expect(text).toContain('BUS 1');
    expect(text).toContain('MP33 MB 5521');
    expect(text).toContain('Arera Colony → School');
    expect(text).toContain('Live tracking and route details of your bus');
    expect(text).toContain('9234234324');
    expect(text).toContain('Students on this bus');
    expect(text).toContain('12');
    expect(text).toContain('Leaves school 2:30 PM');
    expect(text).toContain('Shahpura');
    expect(text).toContain('Departure: 7:10 AM');
    expect(text).toContain('Arrival: 7:50 AM');
    for (const gone of ['My leave', 'Letters', 'Documents', 'Salary']) {
      expect(text).not.toContain(gone);
    }
    expect(tree.root.findAll(n => n.props.title === 'Start trip' && typeof n.props.onPress === 'function').length).toBeGreaterThan(0);
  });
});
