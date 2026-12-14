/**
 * "The app is open" (docs/login-activity.md): told when it comes to the front and then once a minute while it stays there, for the school
 * admin's Login activity. Only for the people who work at the school.
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { authedApi } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import { useSession } from '@/core/session/sessionStore';
import type { UserRole } from '@/core/session/types';

const WATCHED: readonly UserRole[] = [
  'teacher',
  'principal',
  'accountant',
  'receptionist',
  'management',
  'staff',
];

export function useActivityPing() {
  const role = useSession(s =>
    s.status === 'signedIn' ? s.user?.role : undefined,
  );

  useEffect(() => {
    if (!role || !WATCHED.includes(role)) {
      return;
    }
    const tell = () => {
      if (
        AppState.currentState === 'background' ||
        AppState.currentState === 'inactive'
      ) {
        return;
      }
      // A missed minute is nothing to tell the person about.
      authedApi
        .post(ApiEndpoints.activityPing, { platform: 'app' })
        .catch(() => undefined);
    };
    tell();
    const timer = setInterval(tell, 60_000);
    const app = AppState.addEventListener('change', state => {
      if (state === 'active') {
        tell();
      }
    });
    return () => {
      clearInterval(timer);
      app.remove();
    };
  }, [role]);
}
