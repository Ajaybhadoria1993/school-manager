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

/**
 * Precise location, asked together with the rough one: from Android 12 a request for the precise one alone is ignored and no window shows.
 * True only when the precise one is allowed.
 */
export async function allowPreciseLocation(): Promise<boolean> {
  const { ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION } = PermissionsAndroid.PERMISSIONS;
  const answers = await PermissionsAndroid.requestMultiple([ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION]);
  return answers[ACCESS_FINE_LOCATION] === PermissionsAndroid.RESULTS.GRANTED;
}

/** The position now; the error's words say what to do. */
export async function readSpot(): Promise<DeviceSpot> {
  const native = NativeModules.DeviceLocation as NativeLocation | undefined;
  if (Platform.OS !== 'android' || !native) {
    throw new Error('This phone cannot send its location. Ask the school to mark you.');
  }
  if (!(await allowPreciseLocation())) {
    throw new Error('Allow location (precise) for this app, then try again.');
  }
  return native.current();
}
