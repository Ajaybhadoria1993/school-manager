/** A parent with children in two schools moves between them inside the app, without a new code. */
import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import App from '@/App';
import { runFreshInstallGuard } from '@/core/services/freshInstallGuard';
import { useSession } from '@/core/session/sessionStore';
import { tokenStorage } from '@/core/session/tokenStorage';
import { asked, serve, session } from './support/fakeServer';
import { screenText } from './support/screenText';

let tree: ReactTestRenderer.ReactTestRenderer;

const text = () => screenText(tree);
const settle = () =>
  act(async () => {
    await new Promise(done => setTimeout(done, 30));
  });
const tap = async (match: (props: Record<string, unknown>) => boolean) => {
  const node = tree.root.findAll(
    n => typeof n.props.onPress === 'function' && match(n.props),
  )[0];
  await act(async () => node.props.onPress());
  await settle();
};
const press = (label: string) => tap(p => p.accessibilityLabel === label);
const row = (title: string) => tap(p => p.title === title);
const has = (title: string) =>
  tree.root.findAll(n => n.props.title === title).length > 0;

const school = (tenantId: string, name: string, current: boolean) => ({
  tenantId,
  name,
  branch: null,
  medium: null,
  address: '',
  children: [current ? 'Asha Verma' : 'Bina Verma'],
  current,
});

const two = [
  school('s2', 'Moonrise School', false),
  school('s1', 'Sunrise Public School', true),
];

const moved = {
  ...session,
  user: { ...session.user, id: 'p2', tenantId: 's2' },
  tenant: { id: 's2', name: 'Moonrise School' },
  accessToken: 'access-2',
  refreshToken: 'refresh-2',
};

const ok = (data: unknown) => () => ({
  status: 200,
  body: { success: true, data },
});

beforeEach(async () => {
  asked.length = 0;
  await tokenStorage.delete();
  useSession.setState({ status: 'loading', notice: null });
});
afterEach(async () => {
  await act(async () => tree.unmount());
});

const open = async () => {
  await runFreshInstallGuard();
  await tokenStorage.writeTokens('access', 'refresh');
  await act(async () => {
    tree = ReactTestRenderer.create(<App />);
  });
  await settle();
};

it('offers no switch to a parent with one school', async () => {
  serve({ '/parent/schools': ok([two[1]]) });
  await open();
  expect(
    tree.root.findAll(n => n.props.accessibilityLabel === 'Switch school'),
  ).toHaveLength(0);
  await press('More');
  expect(has('Switch school')).toBe(false);
});

it('switches school from the home header, and signs the school left out', async () => {
  serve({
    '/parent/schools': ok(two),
    '/parent-auth/switch-school': ok(moved),
    '/auth/logout': ok({}),
  });
  await open();
  await press('Switch school');
  expect(text()).toContain('Moonrise School');
  expect(text()).toContain('Bina Verma');

  const before = asked.filter(a => a.url === '/parent/children').length;
  await row('Moonrise School');

  expect(asked.find(a => a.url === '/parent-auth/switch-school')?.data).toEqual({
    tenantId: 's2',
    device: expect.stringMatching(/^(android|ios)$/),
  });
  expect(await tokenStorage.readAccessToken()).toBe('access-2');
  expect(asked.find(a => a.url === '/auth/logout')?.data).toEqual({
    refreshToken: 'refresh',
  });
  expect(useSession.getState().status).toBe('signedIn');
  expect(useSession.getState().tenant?.id).toBe('s2');
  // Nothing of the school left is kept: the children are read again.
  expect(
    asked.filter(a => a.url === '/parent/children').length,
  ).toBeGreaterThan(before);
});

it('has the switch under More too', async () => {
  serve({ '/parent/schools': ok(two) });
  await open();
  await press('More');
  await row('Switch school');
  expect(text()).toContain('Moonrise School');
});

it('says why a school could not be opened, and stays where it was', async () => {
  serve({
    '/parent/schools': ok(two),
    '/parent-auth/switch-school': () => ({
      status: 403,
      body: {
        success: false,
        code: 'SCHOOL_NOT_AVAILABLE',
        message: 'That school is not open to this mobile number.',
      },
    }),
  });
  await open();
  await press('Switch school');
  await row('Moonrise School');
  expect(text()).toContain('That school is not open to this mobile number.');
  expect(useSession.getState().tenant?.id).toBe('s1');
  expect(await tokenStorage.readAccessToken()).toBe('access');
});
