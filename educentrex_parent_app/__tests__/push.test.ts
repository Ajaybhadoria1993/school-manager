/** Phone push: the phone tells the server after sign-in, and is forgotten on sign-out. */
import { PermissionsAndroid, Platform } from 'react-native';
import * as messaging from '@react-native-firebase/messaging';
import { startPush, stopPush } from '@/core/services/pushService';
import { asked, serve } from './support/fakeServer';

const token = 'test-phone-token-0123456789abcdef';
const devices = () => asked.filter(a => a.url === '/notifications/devices');
const removals = () =>
  asked.filter(a => a.url === '/notifications/devices/remove');

beforeEach(() => {
  asked.length = 0;
  serve();
  jest.clearAllMocks();
});

it('tells the server which phone this parent is on, and which app it is', async () => {
  await startPush();
  expect(devices()).toEqual([
    { url: '/notifications/devices', data: { token, app: 'parent' } },
  ]);
});

it('tells the server again when Firebase changes the phone token', async () => {
  await startPush();
  const onRefresh = (messaging.onTokenRefresh as jest.Mock).mock.calls[0][1];
  onRefresh('a-new-token-0123456789abcdefgh');
  await new Promise(done => setTimeout(done, 10));
  expect(devices().map(a => (a.data as { token: string }).token)).toEqual([
    token,
    'a-new-token-0123456789abcdefgh',
  ]);
});

it('signing out removes the phone from the server and throws the token away', async () => {
  await startPush();
  await stopPush(true);
  expect(removals()).toEqual([
    { url: '/notifications/devices/remove', data: { token } },
  ]);
  expect(messaging.deleteToken).toHaveBeenCalled();
});

it('a session that already ended does not ask the server, but the token is still thrown away', async () => {
  await startPush();
  await stopPush(false);
  expect(removals()).toEqual([]);
  expect(messaging.deleteToken).toHaveBeenCalled();
});

it('says nothing to the server when the parent refuses notifications (Android 13)', async () => {
  const os = jest.replaceProperty(Platform, 'OS', 'android');
  const version = jest.spyOn(Platform, 'Version', 'get').mockReturnValue(34);
  const ask = jest
    .spyOn(PermissionsAndroid, 'request')
    .mockResolvedValue(PermissionsAndroid.RESULTS.DENIED);
  await startPush();
  expect(ask).toHaveBeenCalledWith(
    PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
  );
  expect(devices()).toEqual([]);
  ask.mockRestore();
  version.mockRestore();
  os.restore();
});

it('never breaks the app when the phone has no Google services', async () => {
  (messaging.getToken as jest.Mock).mockRejectedValueOnce(
    new Error('SERVICE_NOT_AVAILABLE'),
  );
  await expect(startPush()).resolves.toBeUndefined();
  expect(devices()).toEqual([]);
});

it('never breaks the app when the server cannot be reached', async () => {
  serve({
    '/notifications/devices': () => ({ status: 500, body: { success: false } }),
  });
  await expect(startPush()).resolves.toBeUndefined();
});
