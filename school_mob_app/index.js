/**
 * @format
 */

import { AppRegistry } from 'react-native';
import {
  getMessaging,
  setBackgroundMessageHandler,
} from '@react-native-firebase/messaging';
import App from './src/App';
import { name as appName } from './app.json';

// The server's push messages carry a notification, which Android shows by itself while the app is closed; this only tells Firebase the
// app has a handler (without one it logs a warning on every message).
// Without android/app/google-services.json there is no Firebase app and getMessaging() throws; that must not stop the app starting.
try {
  setBackgroundMessageHandler(getMessaging(), async () => {});
} catch {
  // Push is simply off in this build.
}

AppRegistry.registerComponent(appName, () => App);
