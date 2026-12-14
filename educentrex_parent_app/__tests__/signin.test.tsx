/** Mobile number, WhatsApp code, and the school when the number has more than one. */
import React from 'react';
import { TextInput } from 'react-native';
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
const box = (label: string) =>
  tree.root
    .findAllByType(TextInput)
    .find(n => n.props.accessibilityLabel === label)!;
const press = async (label: string) => {
  const button = tree.root.findAll(
    n =>
      n.props.accessibilityLabel === label &&
      typeof n.props.onPress === 'function',
  )[0];
  await act(async () => button.props.onPress());
  await settle();
};
const type = async (label: string, value: string) => {
  await act(async () => box(label).props.onChangeText(value));
  await settle();
};

const sent = {
  success: true,
  data: { resendAfterSeconds: 60, devOtp: '123456' },
};

beforeEach(async () => {
  asked.length = 0;
  await tokenStorage.delete();
  useSession.setState({ status: 'loading', notice: null });
});
afterEach(async () => {
  await act(async () => tree.unmount());
});

const open = async () => {
  await act(async () => {
    tree = ReactTestRenderer.create(<App />);
  });
  await settle();
};

// The server answers every number alike, so nobody can find out which numbers are parents'.
it('says a code comes only if the child studies here, without saying whether it does', async () => {
  serve({
    '/parent-auth/send-otp': () => ({
      status: 200,
      body: { success: true, data: { resendAfterSeconds: 60 } },
    }),
  });
  await open();
  await type('Mobile Number', '9888888888');
  await press('Continue');
  expect(text()).toContain('Verify Phone Number');
  expect(text()).toContain(
    'If your child studies in a school on EduCentrex, a 6-digit OTP is sent on WhatsApp to',
  );
  expect(text()).not.toContain('not registered');
});

it('signs a parent in with the code and shows their child', async () => {
  serve({
    '/parent-auth/send-otp': () => ({ status: 200, body: sent }),
    '/parent-auth/verify-otp': () => ({
      status: 200,
      body: { success: true, data: session },
    }),
  });
  await open();
  await type('Mobile Number', '+91 90000 00001');
  await press('Continue');
  expect(text()).toContain('Verify Phone Number');

  await type('OTP', '123456');
  expect(asked.find(a => a.url === '/parent-auth/verify-otp')?.data).toEqual({
    mobile: '9000000001',
    otp: '123456',
    device: expect.stringMatching(/^(android|ios)$/),
  });
  expect(useSession.getState().status).toBe('signedIn');
  expect(await tokenStorage.readAccessToken()).toBe('access');
  expect(text()).toContain('Asha Verma');
});

it('says a wrong code is wrong and lets the parent type again', async () => {
  serve({
    '/parent-auth/send-otp': () => ({ status: 200, body: sent }),
    '/parent-auth/verify-otp': () => ({
      status: 400,
      body: {
        success: false,
        code: 'OTP_INVALID',
        message: 'That code is not right. Please check and try again.',
      },
    }),
  });
  await open();
  await type('Mobile Number', '9000000001');
  await press('Continue');
  await type('OTP', '000000');
  expect(text()).toContain('That code is not right.');
  expect(box('OTP').props.value).toBe('');
  expect(useSession.getState().status).toBe('signedOut');
});

it('asks which school when the number has two', async () => {
  serve({
    '/parent-auth/send-otp': () => ({ status: 200, body: sent }),
    '/parent-auth/verify-otp': () => ({
      status: 200,
      body: {
        success: true,
        data: {
          chooseSchool: true,
          selectionToken: 'pick',
          schools: ['Moonrise School', 'Sunrise Public School'].map(
            (name, i) => ({
              tenantId: `s${i}`,
              name,
              branch: null,
              medium: null,
              address: '',
              children: ['Asha Verma'],
            }),
          ),
        },
      },
    }),
    '/parent-auth/select-school': () => ({
      status: 200,
      body: { success: true, data: session },
    }),
  });
  await open();
  await type('Mobile Number', '9000000001');
  await press('Continue');
  await type('OTP', '123456');
  expect(text()).toContain('Choose your school');
  await press('Sunrise Public School');
  expect(asked.find(a => a.url === '/parent-auth/select-school')?.data).toEqual(
    expect.objectContaining({ selectionToken: 'pick', tenantId: 's1' }),
  );
  expect(useSession.getState().status).toBe('signedIn');
});

it('signs out when no child of the parent studies there now', async () => {
  serve({
    '/parent/children': () => ({
      status: 403,
      body: { success: false, code: 'NO_ACTIVE_CHILD', message: 'No child' },
    }),
  });
  await runFreshInstallGuard();
  await tokenStorage.writeTokens('access', 'refresh');
  await open();
  expect(useSession.getState().status).toBe('signedOut');
  expect(text()).toContain('No child of yours studies at this school now.');
});
