import { Alert } from 'react-native';
import { useSession } from '@/core/session/sessionStore';

export function confirmSignOut() {
  Alert.alert('Sign out?', 'You will need a new OTP to sign in again.', [
    { text: 'No', style: 'cancel' },
    { text: 'Sign out', onPress: () => void useSession.getState().signOut() },
  ]);
}
