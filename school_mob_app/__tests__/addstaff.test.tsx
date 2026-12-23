/** Add staff on the phone (2026-12-07): the boxes the website asks, its checks, one request, and the next person at once. */
import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { menuFor } from '@/features/more/menu';
import { AddStaffScreen } from '@/features/staff/add/ui/AddStaffScreen';
import { check, emptyStaff, toInput } from '@/features/staff/add/model';

let tree: ReactTestRenderer.ReactTestRenderer;
let client: QueryClient;
let posted: Record<string, unknown>[] = [];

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
const box = (label: string) =>
  tree.root.find(n => n.props.accessibilityLabel === label && typeof n.props.onChangeText === 'function');
const typeIn = async (label: string, text: string) => {
  await act(async () => box(label).props.onChangeText(text));
};
const press = async (label: string) => {
  const all = tree.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function');
  await act(async () => all[all.length - 1].props.onPress());
};
const toggle = async (label: string, on: boolean) => {
  const sw = tree.root.find(n => n.props.accessibilityLabel === label && typeof n.props.onValueChange === 'function');
  await act(async () => sw.props.onValueChange(on));
};
/** A long list draws its first lines only: the search box finds the rest. */
const pick = async (label: string, option: string) => {
  await press(label);
  await typeIn(`Search ${label}`, option.slice(0, 4));
  await press(option);
};

async function open() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => {
    tree = ReactTestRenderer.create(
      <QueryClientProvider client={client}>
        <AddStaffScreen onBack={jest.fn()} />
      </QueryClientProvider>,
    );
  });
  await settle();
}

beforeEach(() => {
  posted = [];
  authedApi.defaults.adapter = async config => {
    const url = String(config.url);
    let data: unknown;
    if (String(config.method) === 'get') {
      data =
        url === '/staff/members/leader-options'
          ? {
              full: true,
              subscription: true,
              roles: [{ key: 'principal', label: 'Principal' }],
              groups: [{ key: 'students', label: 'Students', items: [{ key: 'students.view', label: 'See students' }, { key: 'students.add', label: 'Add students' }] }],
            }
          : url === '/permissions/roles'
          ? { items: [{ key: 'other:lab technician', label: 'Lab technician' }] }
          : { items: [{ id: 'sub1', name: 'Maths' }] };
    } else {
      const body = JSON.parse(String(config.data));
      posted.push(body);
      data = { id: `s${posted.length}`, name: body.name, invite: body.giveLogin ? { email: body.email } : null };
    }
    return { status: 200, statusText: '', headers: {}, config, data: { success: true, data } };
  };
  useSession.setState({ user: { id: 'me', name: 'Priya', role: 'receptionist', tenantId: 's1' } as AuthUser });
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

describe('the rules', () => {
  it('needs the name, the role, and the email while login access is on; a mobile is optional but must be right', () => {
    expect(check(emptyStaff())).toEqual({
      name: 'Enter the name',
      role: 'Choose the role',
      email: 'Enter the email: it is their login',
    });
    const v = { ...emptyStaff(), name: 'Ram', role: 'peon', mobile: '12345', giveLogin: false };
    expect(check(v)).toEqual({ mobile: 'Enter a 10-digit mobile number starting with 6, 7, 8 or 9' });
  });

  it('sends a role the school named as Other with its name', () => {
    const v = { ...emptyStaff(), name: 'Ram', role: 'other:lab technician', mobile: '9876543210', giveLogin: false };
    expect(toInput(v, [{ key: 'other:lab technician', label: 'Lab technician' }])).toMatchObject({ role: 'other', roleOther: 'Lab technician' });
  });
});

describe('the screen', () => {
  it('keeps only 10 digits in the mobile box', async () => {
    await open();
    expect(box('Mobile number').props.maxLength).toBe(10);
    await typeIn('Mobile number', '+91 98765');
    expect(box('Mobile number').props.value).toBe('9198765');
  });

  it('refuses an empty form without a request', async () => {
    await open();
    await press('Add staff');
    expect(posted).toHaveLength(0);
    expect(words()).toContain('Choose the role');
  });

  it('adds one person, then the next one at once', async () => {
    await open();
    await typeIn('Name *', 'Ram Lal');
    await typeIn('Mobile number', '9876543210');
    await toggle('Give login access', false);
    await pick('Role *', 'Peon / attendant');
    await press('Add staff');
    await settle();
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ name: 'Ram Lal', role: 'peon', mobile: '9876543210' });
    expect(words()).toContain('Ram Lal is added');

    await press('Add another staff member');
    expect(box('Name *').props.value).toBe('');
    await typeIn('Name *', 'Sita Devi');
    await typeIn('Mobile number', '9876500000');
    await typeIn('Email *', 'sita@school.test');
    await pick('Role *', 'Lab technician');
    await press('Add staff');
    await settle();
    expect(posted).toHaveLength(2);
    expect(posted[1]).toMatchObject({ name: 'Sita Devi', role: 'other', roleOther: 'Lab technician', giveLogin: true });
  });
});

describe('the people who run the school (2026-12-14)', () => {
  const fill = async () => {
    await typeIn('Name *', 'Priya Nair');
    await typeIn('Mobile number', '9876543210');
    await toggle('Give login access', false);
    await pick('Role *', 'Principal');
  };

  it('offers only the roles below the person adding', async () => {
    await open();
    await press('Role *');
    await typeIn('Search Role *', 'Dire');
    expect(words()).not.toContain('Director');
  });

  it('asks a Principal what they may do, everything on, and sends full access', async () => {
    await open();
    await fill();
    expect(words()).toContain('All access');
    await press('Add staff');
    await settle();
    expect(posted[0]).toMatchObject({ role: 'principal', access: { full: true } });
  });

  it('a box turned off is not given, nor what needed it', async () => {
    await open();
    await fill();
    await toggle('See students', false);
    await press('Add staff');
    await settle();
    expect(posted[0]).toMatchObject({ access: { full: false, permissions: [] } });
  });
});

describe('the Subscription tick (2026-12-14)', () => {
  const LABEL = 'Subscription: see the plan and pay';

  it('is off to begin with, and goes with the access when turned on', async () => {
    await open();
    await typeIn('Name *', 'Priya Nair');
    await typeIn('Mobile number', '9876543210');
    await toggle('Give login access', false);
    await pick('Role *', 'Principal');
    await toggle(LABEL, true);
    await press('Add staff');
    await settle();
    expect(posted[0]).toMatchObject({ access: { full: true, subscription: true } });
  });

  it('puts the page on the menu of the school admin and of whoever was given it', () => {
    const titles = (u: Partial<AuthUser>) => menuFor({ id: 'me', name: 'A', tenantId: 's1', ...u } as AuthUser).flatMap(g => g.entries.map(e => e.title));
    expect(titles({ role: 'school_admin' })).toContain('Subscription');
    expect(titles({ role: 'principal' })).not.toContain('Subscription');
    expect(titles({ role: 'principal', permissions: ['subscription.manage'] })).toContain('Subscription');
    expect(titles({ role: 'staff', permissions: ['subscription.manage'] })).toContain('Subscription');
  });
});

describe('a post above the main admin (2026-12-20)', () => {
  const asAdmin = (above = { key: 'director', label: 'Director' }) => {
    const usual = authedApi.defaults.adapter as (c: unknown) => Promise<{ data: { data: unknown } }>;
    authedApi.defaults.adapter = async config => {
      const url = String(config.url);
      const answer = (data: unknown) => ({ status: 200, statusText: '', headers: {}, config, data: { success: true, data } });
      if (url === '/staff/members/leader-options') {
        return answer({
          full: true,
          adminPost: 'Principal',
          roles: [{ ...above, above: true }],
          groups: [{ key: 'students', label: 'Students', items: [{ key: 'students.view', label: 'See students' }] }],
        });
      }
      if (url === '/role-change') {
        if (String(config.method) === 'post') {
          posted.push(JSON.parse(String(config.data)));
          return answer({ id: 'r1' });
        }
        return answer({ current: 'Principal', request: null });
      }
      return usual(config) as never;
    };
    useSession.setState({ user: { id: 'me', name: 'Priya', role: 'school_admin', tenantId: 's1' } as AuthUser });
  };
  const fill = async (role = 'Director') => {
    await typeIn('Name *', 'Amit Shah');
    await typeIn('Mobile number', '9876543210');
    await toggle('Give login access', false);
    await pick('Role *', role);
    await press('Add staff');
    await settle();
  };

  it('asks first; Only add sends the person alone', async () => {
    asAdmin();
    await open();
    await fill();
    expect(posted).toHaveLength(0);
    expect(words()).toContain('You are the Principal. You are adding a Director.');
    await press('Only add');
    await settle();
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ role: 'director' });
  });

  it('says "an Owner", not "a Owner"', async () => {
    asAdmin({ key: 'owner', label: 'Owner' });
    await open();
    await fill('Owner');
    expect(words()).toContain('You are adding an Owner.');
  });

  it('can also ask for the same role, with a reason', async () => {
    asAdmin();
    await open();
    await fill();
    await press('Add and change my role');
    await typeIn('Reason', 'I am a director too');
    await press('Add and send request');
    await settle();
    expect(posted).toHaveLength(2);
    expect(posted[1]).toEqual({ role: 'Director', reason: 'I am a director too' });
  });
});

describe('the school\'s own fields for its staff (Staff > Manage fields)', () => {
  const PAN = { key: 'c_pan00001', label: 'PAN number', type: 'text' as const, options: [], mode: 'required' as const };
  const SETTINGS = { fields: { gender: 'hidden' as const, pincode: 'hidden' as const, dateOfBirth: 'required' as const }, customFields: [PAN] };
  const withSettings = () => {
    const usual = authedApi.defaults.adapter as (c: unknown) => Promise<unknown>;
    authedApi.defaults.adapter = async config =>
      String(config.url) === '/staff/members/settings'
        ? { status: 200, statusText: '', headers: {}, config, data: { success: true, data: SETTINGS } }
        : (usual(config) as never);
  };

  it('needs what is mandatory, and sends the school\'s own answers', () => {
    const v = { ...emptyStaff(), name: 'Ram', role: 'peon', mobile: '9876543210', giveLogin: false };
    expect(check(v, SETTINGS)).toEqual({ dateOfBirth: 'Enter the date of birth', 'custom.c_pan00001': 'Enter the PAN number' });
    const filled = { ...v, dateOfBirth: '1990-04-01', own: { c_pan00001: ' ABCDE1234F ' } };
    expect(check(filled, SETTINGS)).toEqual({});
    expect(toInput(filled, [], null, SETTINGS)).toMatchObject({ custom: { c_pan00001: 'ABCDE1234F' } });
  });

  it('the screen leaves out what is not asked and asks the school\'s own', async () => {
    withSettings();
    await open();
    expect(words()).not.toContain('Gender');
    expect(words()).not.toContain('PIN code');
    await typeIn('Name *', 'Ram Lal');
    await typeIn('Mobile number', '9876543210');
    await toggle('Give login access', false);
    await pick('Role *', 'Peon / attendant');
    await press('Add staff');
    expect(words()).toContain('Enter the PAN number');
    expect(posted).toHaveLength(0);
    await typeIn('PAN number *', 'ABCDE1234F');
  });
});
