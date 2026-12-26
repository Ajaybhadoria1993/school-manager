/** The school bus of a teacher or a staff member on the phone (2026-12-15): assigned when adding, from the list row, and seen live in My bus. */
import React from 'react';
import { Linking, Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { menuFor } from '@/features/more/menu';
import { personBusApi } from '@/features/personbus/api';
import { askPersonBus } from '@/features/personbus/asks';
import { busState, type MyBus } from '@/features/personbus/model';
import { MyBusScreen } from '@/features/personbus/ui/MyBusScreen';
import { AddStaffScreen } from '@/features/staff/add/ui/AddStaffScreen';

let tree: ReactTestRenderer.ReactTestRenderer;
let client: QueryClient;
let sent: { method: string; url: string; body: Record<string, unknown> }[] = [];
let mine: MyBus = { assigned: false };
let riding: { routeId: string; routeName: string; vehicle: string | null } | null = null;

const ROUTES = [
  { id: 'r1', name: 'Arera Colony to School', vehicle: 'BUS 1', stops: ['Arera Colony', 'Shahpura'] },
  { id: 'r2', name: 'Kolar Road to School', vehicle: null, stops: [] },
];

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
  const all = tree.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function');
  await act(async () => all[all.length - 1].props.onPress());
  await settle();
};
const typeIn = async (label: string, text: string) => {
  const box = tree.root.find(n => n.props.accessibilityLabel === label && typeof n.props.onChangeText === 'function');
  await act(async () => box.props.onChangeText(text));
};
const toggle = async (label: string, on: boolean) => {
  const sw = tree.root.find(n => n.props.accessibilityLabel === label && typeof n.props.onValueChange === 'function');
  await act(async () => sw.props.onValueChange(on));
};

async function show(page: React.ReactElement) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => {
    tree = ReactTestRenderer.create(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
  });
  await settle();
}

beforeEach(() => {
  sent = [];
  mine = { assigned: false };
  riding = null;
  authedApi.defaults.adapter = async config => {
    const url = String(config.url);
    const method = String(config.method);
    let data: unknown = {};
    if (method === 'get') {
      if (url === '/staff/bus-choices') {
        data = { items: ROUTES };
      } else if (url === '/transport/my-bus') {
        data = mine;
      } else if (/^\/staff\/(teachers|members)\/[^/]+\/bus$/.test(url)) {
        data = { bus: riding };
      } else if (url === '/staff/members/leader-options') {
        data = { full: true, subscription: true, roles: [], groups: [] };
      } else if (url === '/permissions/roles') {
        data = { items: [] };
      } else if (url === '/subjects') {
        data = { items: [] };
      }
    } else {
      const body = JSON.parse(String(config.data));
      sent.push({ method, url, body });
      data = url === '/staff/members' ? { id: 's1', name: body.name, invite: null } : {};
    }
    return { status: 200, statusText: '', headers: {}, config, data: { success: true, data } };
  };
  useSession.setState({ user: { id: 'me', name: 'Priya', role: 'receptionist', tenantId: 's1' } as AuthUser });
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

describe('My bus', () => {
  it('says no bus has been given when none is assigned', async () => {
    await show(<MyBusScreen onBack={jest.fn()} />);
    expect(words()).toContain('No school bus has been given to you');
  });

  it('shows the live bus: what it is doing, the driver, the stops, and opens it in Google Maps', async () => {
    mine = {
      assigned: true,
      route: {
        name: 'Arera Colony to School',
        from: 'Arera Colony',
        to: 'School',
        stops: [
          { name: 'Arera Colony', pickupTime: '07:30', dropTime: null },
          { name: 'Shahpura', pickupTime: '07:45', dropTime: null },
        ],
      },
      vehicle: { number: 'BUS 1', registrationNumber: 'MP04 AB 1234' },
      driver: { name: 'Raju Singh', mobile: '9876543210' },
      tracking: {
        enabled: true,
        live: { lat: 23.2, lng: 77.4, speedKmph: 31.6, ageSeconds: 8 },
        lastSeenSeconds: 8,
        paused: null,
      },
    };
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue();
    await show(<MyBusScreen onBack={jest.fn()} />);
    const text = words();
    expect(text).toContain('On the way');
    expect(text).toContain('32 km/h');
    expect(text).toContain('BUS 1 · MP04 AB 1234');
    expect(text).toContain('Raju Singh');
    expect(text).toContain('1.');
    expect(text).toContain('Shahpura');
    await press('Open the bus in Google Maps');
    expect(open).toHaveBeenCalledWith('https://www.google.com/maps/search/?api=1&query=23.2,77.4');
    await press('Call Raju Singh');
    expect(open).toHaveBeenCalledWith('tel:9876543210');
    open.mockRestore();
  });

  it('says the bus is not running when it has not reported', () => {
    const state = busState({ assigned: true, tracking: { enabled: true, live: null, lastSeenSeconds: null, paused: null } });
    expect(state.label).toBe('Not started');
    expect(busState({ assigned: true, tracking: { enabled: false, live: null, lastSeenSeconds: null, paused: null } }).label).toBe('Tracking off');
  });
});

describe('the menu', () => {
  it('shows My bus only to someone who has a bus', () => {
    const teacher = { id: 't', name: 'Asha', role: 'teacher', tenantId: 's1' } as AuthUser;
    const titles = (hasBus: boolean) => menuFor(teacher, { hasBus }).flatMap(g => g.entries.map(e => e.title));
    expect(titles(true)).toContain('My bus');
    expect(titles(false)).not.toContain('My bus');
    expect(menuFor(teacher).flatMap(g => g.entries.map(e => e.title))).not.toContain('My bus');
  });
});

describe('the School bus window of a list row', () => {
  it('starts on the route the person rides and sends the new one', async () => {
    riding = { routeId: 'r1', routeName: 'Arera Colony to School', vehicle: 'BUS 1' };
    const spec = await askPersonBus('teacher', 't1', 'Asha Verma');
    expect(spec.title).toBe('School bus · Asha Verma');
    expect(spec.start).toEqual({ routeId: 'r1' });
    await spec.send({ text: { routeId: 'r2' }, lines: [] });
    expect(sent).toEqual([{ method: 'put', url: '/staff/teachers/t1/bus', body: { routeId: 'r2' } }]);
  });

  it('takes a staff member off the bus with an empty route', async () => {
    const spec = await askPersonBus('staff', 's9', 'Ram');
    await spec.send({ text: { routeId: '' }, lines: [] });
    expect(sent).toEqual([{ method: 'put', url: '/staff/members/s9/bus', body: { routeId: null } }]);
  });

  it('keeps a route closed since in the list, named as closed', async () => {
    riding = { routeId: 'gone', routeName: 'Old route', vehicle: null };
    const spec = await askPersonBus('staff', 's9', 'Ram');
    const field = spec.fields?.({ text: {}, lines: [] })[0];
    expect(field && 'options' in field ? field.options.map(o => o.label) : []).toContain('Old route (closed)');
    expect(await personBusApi.of('staff', 's9')).toEqual(riding);
  });
});

describe('Add staff with a bus', () => {
  const fill = async () => {
    await typeIn('Name *', 'Ram Lal');
    // Mobile is mandatory only when the school says so (Staff > Manage fields); the default asks it without the star.
    await typeIn('Mobile number', '9876543210');
    await toggle('Give login access', false);
    await press('Role *');
    await typeIn('Search Role *', 'Peon');
    await press('Peon / attendant');
  };

  it('adds the person, then puts them on the chosen route', async () => {
    await show(<AddStaffScreen onBack={jest.fn()} />);
    await fill();
    await toggle('School bus needed', true);
    await press('Route *');
    await press('Arera Colony to School · BUS 1');
    await press('Add staff');
    await settle();
    expect(sent.map(s => `${s.method} ${s.url}`)).toEqual(['post /staff/members', 'put /staff/members/s1/bus']);
    expect(sent[1].body).toEqual({ routeId: 'r1' });
  });

  it('asks for the route when the bus is on and none is chosen, without any request', async () => {
    await show(<AddStaffScreen onBack={jest.fn()} />);
    await fill();
    await toggle('School bus needed', true);
    await press('Add staff');
    expect(sent).toHaveLength(0);
    expect(words()).toContain('Choose the school bus route, or switch the bus off.');
  });

  it('makes no bus request when the bus is off', async () => {
    await show(<AddStaffScreen onBack={jest.fn()} />);
    await fill();
    await press('Add staff');
    await settle();
    expect(sent.map(s => `${s.method} ${s.url}`)).toEqual(['post /staff/members']);
  });
});
