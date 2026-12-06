/** Tells Android the app is ready, so the launch window can go. */
import { NativeModules } from 'react-native';

export function hideNativeSplash(): void {
  (NativeModules.AppSplash as { hide?: () => void } | undefined)?.hide?.();
}
