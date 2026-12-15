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
setBackgroundMessageHandler(getMessaging(), async () => {});

AppRegistry.registerComponent(appName, () => App);
