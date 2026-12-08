/**
 * The phone's camera permission (2026-12-08). The QR scanner (react-native-camera-kit) declares CAMERA in the app, and once it is declared
 * Android also asks it of every camera photo (react-native-image-picker refuses with "permission" until it is given), so every use of the
 * camera asks here first.
 */
import { PermissionsAndroid, Platform } from 'react-native';

export async function askCamera(): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return true;
  }
  const camera = PermissionsAndroid.PERMISSIONS.CAMERA;
  if (await PermissionsAndroid.check(camera)) {
    return true;
  }
  const answer = await PermissionsAndroid.request(camera, {
    title: 'Use the camera',
    message: 'EduShiksha uses the camera to scan the school QR code and to take photos.',
    buttonPositive: 'Allow',
    buttonNegative: 'Not now',
  });
  return answer === PermissionsAndroid.RESULTS.GRANTED;
}
