/**
 * Where the phone is, for marking attendance at school (2026-12-16). Android only (LocationModule.kt). The permission is asked here, at the
 * first mark of a school that has a map pin, not before.
 */
import { NativeModules, PermissionsAndroid, Platform } from 'react-native';

export interface DeviceSpot {
  latitude: number;
  longitude: number;
  /** How many metres the phone says it may be out. */
  accuracy: number;
}

interface NativeLocation {
  current(): Promise<DeviceSpot>;
}

/** The position now; the error's words say what to do. */
export async function readSpot(): Promise<DeviceSpot> {
  const native = NativeModules.DeviceLocation as NativeLocation | undefined;
  if (Platform.OS !== 'android' || !native) {
    throw new Error('This phone cannot send its location. Ask the school to mark you.');
  }
  const answer = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
    {
      title: 'Use your location',
      message: 'Your school marks attendance only at school, so EduCentrex checks where you are when you mark.',
      buttonPositive: 'Allow',
      buttonNegative: 'Not now',
    },
  );
  if (answer !== PermissionsAndroid.RESULTS.GRANTED) {
    throw new Error('Allow location (precise) for this app, then try again.');
  }
  return native.current();
}
