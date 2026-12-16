import React from 'react';
import { TextInput } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { api, refreshApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import { tokenStorage } from '@/core/session/tokenStorage';
import App from '@/App';

jest.mock('socket.io-client', () => ({
  io: () => ({
    on: jest.fn(),
    connect: jest.fn(),
    disconnect: jest.fn(),
    removeAllListeners: jest.fn(),
  }),
}));

const asked: string[] = [];

function serveSignIn(role: string) {
  api.defaults.adapter = async config => {
    asked.push(String(config.url));
    return {
      status: 200,
      statusText: '',
      headers: {},
      config,
      data: {
        success: true,
        data: {
          user: { id: '1', name: 'A B', role, tenantId: 's1' },
          tenant: {
            id: 's1',
            name: 'School',
            isActive: true,
            approvalStatus: 'approved',
          },
          accessToken: 'access',
          refreshToken: 'refresh',
        },
      },
    };
  };
  refreshApi.defaults.adapter = async config => {
    asked.push(String(config.url));
    return { status: 200, statusText: '', headers: {}, config, data: {} };
  };
}

beforeEach(async () => {
  asked.length = 0;
  await tokenStorage.delete();
});

it('opens on the sign-in page when no one is signed in', async () => {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = ReactTestRenderer.create(<App />);
  });
  expect(useSession.getState().status).toBe('signedOut');
  const labels = tree.root
    .findAllByType(TextInput)
    .map(box => box.props.accessibilityLabel);
  expect(labels).toEqual(['Email or username', 'Password']);
  await act(async () => tree.unmount());
});

it('keeps a staff sign-in in the secure store', async () => {
  serveSignIn('receptionist');
  await useSession.getState().signIn('desk@example.com', 'x');
  expect(useSession.getState().status).toBe('signedIn');
  expect(await tokenStorage.readAccessToken()).toBe('access');

  await useSession.getState().signOut();
  expect(useSession.getState().status).toBe('signedOut');
  expect(await tokenStorage.readAccessToken()).toBeNull();
  expect(await tokenStorage.readRefreshToken()).toBeNull();
  expect(asked).toContain('/auth/logout');
});

it('refuses a parent and ends that sign-in on the server', async () => {
  serveSignIn('parent');
  useSession.setState({ status: 'signedOut' });
  await expect(
    useSession.getState().signIn('p@example.com', 'x'),
  ).rejects.toThrow('school staff');
  expect(useSession.getState().status).toBe('signedOut');
  expect(await tokenStorage.readAccessToken()).toBeNull();
  expect(asked).toEqual(['/auth/login', '/auth/logout']);
});

it('signs in with a Google token the same way and keeps the sign-in', async () => {
  serveSignIn('teacher');
  await useSession.getState().signInWithGoogle('google-id-token');
  expect(asked[0]).toBe('/auth/google');
  expect(useSession.getState().status).toBe('signedIn');
  expect(await tokenStorage.readAccessToken()).toBe('access');
  await useSession.getState().signOut();
});

it('refuses a parent who comes in with Google, as with a password', async () => {
  serveSignIn('parent');
  useSession.setState({ status: 'signedOut' });
  await expect(
    useSession.getState().signInWithGoogle('google-id-token'),
  ).rejects.toThrow('school staff');
  expect(useSession.getState().status).toBe('signedOut');
  expect(asked).toEqual(['/auth/google', '/auth/logout']);
});
