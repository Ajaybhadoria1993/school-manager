/**
 * A school with a map pin (2026-12-16): the server asks for the location, the phone reads it then, and the mark is sent again with it.
 */
import { NativeModules, PermissionsAndroid, Platform } from 'react-native';
import { authedApi } from '@/core/network/apiClient';
import { homeApi } from '@/features/home/api';

const SPOT = { latitude: 23.2, longitude: 77.4, accuracy: 9 };
const sent: unknown[] = [];

/** Refuses a mark without a location, as a school with a pin does. */
function serve() {
  authedApi.defaults.adapter = async config => {
    const body = JSON.parse(String(config.data));
    sent.push(body);
    const answer = (status: number, data: unknown) => ({ status, statusText: '', headers: {}, config, data });
    if (!body.location) {
      const response = answer(409, { success: false, message: 'Attendance is marked only at school.', code: 'LOCATION_NEEDED' });
      return Promise.reject(Object.assign(new Error('refused'), { isAxiosError: true, response, config }));
    }
    return answer(200, { success: true, data: { action: 'in' } });
  };
}

const current = jest.fn(async () => SPOT);
const { ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION } = PermissionsAndroid.PERMISSIONS;
const answers = (fine: 'granted' | 'denied') =>
  ({ [ACCESS_FINE_LOCATION]: fine, [ACCESS_COARSE_LOCATION]: 'granted' }) as Awaited<ReturnType<typeof PermissionsAndroid.requestMultiple>>;
let permission: jest.SpyInstance;

beforeEach(() => {
  Platform.OS = 'android';
  sent.length = 0;
  current.mockClear();
  NativeModules.DeviceLocation = { current };
  permission = jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue(answers(PermissionsAndroid.RESULTS.GRANTED));
  serve();
});
afterEach(() => {
  permission.mockRestore();
  delete NativeModules.DeviceLocation;
});

it('reads the location when asked, and sends the button and the QR again with it', async () => {
  await homeApi.markPresent('staff');
  await homeApi.scanQr('educentrex-attendance:x');
  expect(sent).toEqual([{}, { location: SPOT }, { code: 'educentrex-attendance:x' }, { code: 'educentrex-attendance:x', location: SPOT }]);
});

it('asks for the rough and the precise location together, or Android 12 shows no window', async () => {
  await homeApi.markPresent('staff');
  expect(permission).toHaveBeenCalledWith([ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION]);
});

it('says what to do when location is not allowed, and sends nothing more', async () => {
  // "Approximate" chosen: the rough one is allowed, the precise one is not.
  permission.mockResolvedValue(answers(PermissionsAndroid.RESULTS.DENIED));
  await expect(homeApi.markPresent('teacher')).rejects.toThrow('Allow location (precise)');
  expect(sent).toEqual([{}]);
  expect(current).not.toHaveBeenCalled();
});
