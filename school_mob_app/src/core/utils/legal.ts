/** The Privacy Policy and Terms pages of the school server, opened in the phone's browser (Play asks for the policy inside the app). */
import { Linking } from 'react-native';
import { env } from '@/core/config/env';

const open = (path: string) =>
  void Linking.openURL(`${env.origin}${path}`).catch(() => undefined);

export const openPrivacy = () => open('/privacy');
export const openTerms = () => open('/terms');
/** How to ask for one's account and its data to be deleted. */
export const openDeletion = () => open('/data-deletion');
