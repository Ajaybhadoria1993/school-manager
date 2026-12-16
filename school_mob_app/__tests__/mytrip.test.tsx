/** The driver's "My trip" card: Start trip hands the phone's service its key; End trip stops it and tells the school. */
import React from 'react';
import { Alert, NativeModules, Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import { useSession } from '@/core/session/sessionStore';
import { MyTripCard } from '@/features/trip/ui/MyTripCard';

const phone = { running: false, sent: 0, lastSentAt: 0, speedKmph: null as number | null, problem: null as string | null };
const native = {
  start: jest.fn(async () => {
    phone.running = true;
  }),
  stop: jest.fn(async () => {
    phone.running = false;
  }),
  status: jest.fn(async () => ({ ...phone })),
  locationOn: jest.fn(async () => true),
  openBatterySettings: jest.fn(async () => undefined),
};

const BUS = {
  id: 'v1',
  number: 'Bus 5',
  registrationNumber: 'MP09 AB 1234',
  routes: ['Route A'],
  plan: [{ name: 'Route A', from: 'Arera', to: 'School', morningStart: '07:00', afternoonStart: '14:30', stops: [{ name: 'Arera', pickupTime: '07:10', dropTime: '14:40' }, { name: 'School gate', pickupTime: '07:50', dropTime: null }] }],
  driver: { name: 'Ramesh', mobile: '9876543210' },
  students: 7,
  speedLimitKmph: 40,
  position: null,
  from: null,
};
const IDLE = { isDriver: true, message: null, vehicles: [BUS], givenAway: [], drivers: [{ id: 'd2', name: 'Suresh' }], running: null };
let mine: object;
const posted: { url: string; data: unknown }[] = [];
const asked: string[] = [];
let client: QueryClient;
let tree: ReactTestRenderer.ReactTestRenderer;

const settle = async () => {
  for (let i = 0; i < 8; i += 1) {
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
const press = async (title: string) => {
  const button = tree.root.findAll(n => n.props.title === title && typeof n.props.onPress === 'function').at(0);
  await act(async () => button?.props.onPress());
  await settle();
};
async function show() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => {
    tree = ReactTestRenderer.create(
      <QueryClientProvider client={client}>
        <MyTripCard />
      </QueryClientProvider>,
    );
  });
  await settle();
}

beforeEach(() => {
  Object.assign(phone, { running: false, sent: 0, lastSentAt: 0, speedKmph: null, problem: null });
  posted.length = 0;
  jest.clearAllMocks();
  NativeModules.TripTracker = native;
  mine = IDLE;
  // Every "are you sure" box is answered with its own button, not Cancel.
  asked.length = 0;
  jest.spyOn(Alert, 'alert').mockImplementation((title, _message, buttons) => {
    asked.push(String(title));
    buttons?.at(-1)?.onPress?.();
  });
  authedApi.defaults.adapter = async config => {
    const url = String(config.url);
    if (config.method === 'post') {
      posted.push({ url, data: config.data ? JSON.parse(String(config.data)) : undefined });
    }
    const data = url === '/transport/my-trip/start' ? { key: 'v1.secret', vehicle: BUS } : url === '/transport/my-trip' ? mine : null;
    return { status: 200, statusText: '', headers: {}, config, data: { success: true, data } };
  };
});
afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
  useSession.setState({ tenant: null });
});

it('starts the trip on the phone’s service and ends it', async () => {
  await show();
  const text = words();
  for (const part of ['Bus 5', 'MP09 AB 1234', 'Arera → School', 'Leaves school 2:30 PM', 'Arera', 'Departure: 7:10 AM', 'Arrival: 7:50 AM', 'Current location', 'Due at school', 'Bus details', '9876543210', 'Route details', 'Students on this bus', '7']) {
    expect(text).toContain(part);
  }
  expect(words()).toContain('Not started');

  await press('Start trip');
  expect(posted[0]).toEqual({ url: '/transport/my-trip/start', data: { vehicleId: 'v1' } });
  expect(native.start).toHaveBeenCalledWith(`${ApiEndpoints.baseUrl}/transport/tracking/ping`, 'v1.secret', 'Bus 5');
  expect(words()).toContain('Running');

  await press('End trip');
  expect(asked).toEqual(['Start the trip of Bus 5?', 'End the trip?']);
  expect(native.stop).toHaveBeenCalled();
  expect(posted.at(-1)?.url).toBe('/transport/my-trip/end');
  expect(words()).toContain('Not started');
});

it('can still end a running trip after the school’s tracking is switched off, and stops sharing', async () => {
  phone.running = true;
  mine = { ...IDLE, running: { vehicleId: 'v1', paused: null } };
  useSession.setState({ tenant: { disabledFeatures: ['busTracking'] } as never });
  await show();
  expect(native.stop).toHaveBeenCalled();
  expect(words()).toContain('turned off for your school');
  expect(words()).not.toContain('Pause trip');
  await press('End trip');
  expect(posted.at(-1)?.url).toBe('/transport/my-trip/end');
});

it('does not start when Location is off', async () => {
  native.locationOn.mockResolvedValueOnce(false);
  await show();
  await press('Start trip');
  expect(native.start).not.toHaveBeenCalled();
  expect(posted).toEqual([]);
});

it('takes the trip back from the school when the phone cannot share', async () => {
  native.start.mockRejectedValueOnce(new Error('no'));
  await show();
  await press('Start trip');
  expect(posted.map(p => p.url)).toEqual(['/transport/my-trip/start', '/transport/my-trip/end']);
});

it('shows the school’s words to a driver with no bus, and nothing to anybody else', async () => {
  mine = { ...IDLE, message: 'You are not on a route with a vehicle yet.', vehicles: [] };
  await show();
  expect(words()).toContain('not on a route');
  await act(async () => tree.unmount());
  client.clear();

  mine = { ...IDLE, isDriver: false, vehicles: [] };
  await show();
  expect(words()).toBe('');
});

const tap = async (label: string) => {
  const button = tree.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function').at(0);
  await act(async () => button?.props.onPress());
  await settle();
};
const type = async (label: string, value: string) => {
  const box = tree.root.findAll(n => n.props.label === label && typeof n.props.onChangeText === 'function').at(0);
  await act(async () => box?.props.onChangeText(value));
};

it('shows the route, and pauses with a reason before it can resume', async () => {
  phone.running = true;
  mine = { ...IDLE, running: { vehicleId: 'v1', startedAt: '2026-12-14T02:00:00.000Z', paused: null } };
  await show();
  // The route is always open: it is what the driver came to read.
  expect(words()).toContain('Arera');
  expect(words()).toContain('Departure: 7:10 AM');

  await press('Pause trip');
  // The window's own button sends nothing until a reason is given.
  await press('Pause trip');
  expect(posted).toEqual([]);
  await tap('Puncture');
  const save = tree.root.findAll(n => n.props.title === 'Pause trip' && typeof n.props.onPress === 'function').at(-1);
  await act(async () => save?.props.onPress());
  await settle();
  expect(posted).toEqual([{ url: '/transport/my-trip/pause', data: { reason: 'Puncture' } }]);
  expect(native.stop).not.toHaveBeenCalled();

  mine = { ...IDLE, running: { vehicleId: 'v1', startedAt: '2026-12-14T02:00:00.000Z', paused: { since: '2026-12-14T02:10:00.000Z', reason: 'Puncture' } } };
  await act(async () => {
    await client.invalidateQueries({ queryKey: ['my-trip'] });
  });
  await settle();
  expect(words()).toContain('Paused: Puncture');
  await press('Resume trip');
  expect(asked).toContain('Resume the trip?');
  expect(posted.at(-1)?.url).toBe('/transport/my-trip/resume');
});

it('gives today’s ride without any reason too (an emergency has no time to explain)', async () => {
  await show();
  await press('Give today\'s ride to another driver');
  const choose = tree.root.findAll(n => n.props.label === 'Which driver?' && typeof n.props.onChange === 'function').at(0);
  await act(async () => choose?.props.onChange('d2'));
  const save = tree.root.findAll(n => n.props.title === 'Give ride' && typeof n.props.onPress === 'function').at(0);
  await act(async () => save?.props.onPress());
  await settle();
  expect(posted).toEqual([{ url: '/transport/my-trip/handover', data: { vehicleId: 'v1', toDriverId: 'd2', reason: '' } }]);
});

it('gives today’s ride to another driver with a reason, and takes it back', async () => {
  await show();
  await press('Give today\'s ride to another driver');
  const save = () => tree.root.findAll(n => n.props.title === 'Give ride' && typeof n.props.onPress === 'function').at(0);
  await act(async () => save()?.props.onPress());
  expect(posted).toEqual([]);
  const choose = tree.root.findAll(n => n.props.label === 'Which driver?' && typeof n.props.onChange === 'function').at(0);
  await act(async () => choose?.props.onChange('d2'));
  await type('Reason (optional)', 'Fever');
  await act(async () => save()?.props.onPress());
  await settle();
  expect(posted).toEqual([{ url: '/transport/my-trip/handover', data: { vehicleId: 'v1', toDriverId: 'd2', reason: 'Fever' } }]);

  mine = { ...IDLE, vehicles: [], givenAway: [{ vehicleId: 'v1', number: 'Bus 5', toName: 'Suresh', reason: 'Fever' }] };
  await act(async () => {
    await client.invalidateQueries({ queryKey: ['my-trip'] });
  });
  await settle();
  expect(words()).toContain('Bus 5 is with Suresh today: Fever');
  await press('Take back');
  expect(posted.at(-1)).toEqual({ url: '/transport/my-trip/take-back', data: { vehicleId: 'v1' } });
});
