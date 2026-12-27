import { Alert } from 'react-native';
import { apiErrorMessage } from '@/core/network/apiClient';

/**
 * Asks before a WhatsApp message goes: it reaches the parent at once and cannot be taken back. What came of it is said in the phone's own
 * window too: the line at the foot of the screen is hidden behind an open sheet (the fee bill's). `busy` is told while it is being sent.
 */
export function confirmWhatsApp(
  what: string,
  mobile: string,
  send: () => Promise<string>,
  busy: (on: boolean) => void,
): void {
  const go = async () => {
    busy(true);
    try {
      Alert.alert('Sent on WhatsApp', `${what} was sent to ${await send()}.`);
    } catch (e) {
      Alert.alert('Not sent', apiErrorMessage(e));
    } finally {
      busy(false);
    }
  };
  Alert.alert(
    'Send on WhatsApp?',
    `${what} will be sent to the parent on WhatsApp: ${mobile}. It goes at once and cannot be taken back.`,
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Send', onPress: () => void go() },
    ],
  );
}
