/** Asked before something written is left without saving (2026-12-31, the owner), in the same words as the website. */
import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { usePreventRemove } from '@react-navigation/native';
import { useRootNavigation } from '@/navigation/routes';
import { showToast } from './toast';

export const askDiscard = (onLeave: () => void) =>
  Alert.alert(
    'Discard changes?',
    'What you changed here is not saved. If you leave now, it is lost.',
    [
      { text: 'Stay', style: 'cancel' },
      { text: 'Discard changes', style: 'destructive', onPress: onLeave },
    ],
  );

/** A window's way out (the cross, Cancel, a tap outside, the phone's Back): shut while saving, asked when something is written. */
export const leaveWindow =
  (changed: boolean, busy: boolean, onClose: () => void) => () => {
    if (busy) {
      return;
    }
    if (changed) {
      askDiscard(onClose);
    } else {
      onClose();
    }
  };

/**
 * The same for a whole page: its Back button, the phone's Back and the swipe. Returns what to call once it is saved: the page is then left
 * without a question.
 */
export function useDiscardGuard(
  changed: boolean,
  busy: boolean,
  onBack: () => void,
): () => void {
  const navigation = useRootNavigation();
  const [saved, setSaved] = useState(false);
  usePreventRemove(changed && !saved, ({ data }) => {
    if (busy) {
      showToast('Saving, please wait.');
    } else {
      askDiscard(() => navigation.dispatch(data.action));
    }
  });
  // After the guard above is off, so nothing holds the page.
  useEffect(() => {
    if (saved) {
      onBack();
    }
    // Once, when it is saved: onBack is a new function on every draw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved]);
  return () => setSaved(true);
}
