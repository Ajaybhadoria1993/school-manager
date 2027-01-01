/** Whether the app is in front of the person: not behind another app, and the phone not locked. */
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

export function useAppInFront(): boolean {
  const [inFront, setInFront] = useState(
    () => AppState.currentState !== 'background',
  );
  useEffect(() => {
    const sub = AppState.addEventListener('change', state =>
      setInFront(state === 'active'),
    );
    return () => sub.remove();
  }, []);
  return inFront;
}
