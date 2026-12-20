/**
 * Who is signed in. Starting, signing in and signing out all go through here, so
 * tokens, cached reads and the live line are always cleared together.
 */
import { create } from 'zustand';
import {
  apiErrorMessage,
  type SessionEndReason,
} from '@/core/network/apiClient';
import { queryClient } from '@/core/query/queryClient';
import { stopPush } from '@/core/services/pushService';
import { disconnectLive } from '@/core/services/socketService';
import { tokenStorage } from '@/core/session/tokenStorage';
import type { AuthUser, Me, Session, Tenant } from '@/core/session/types';
import { authApi } from '@/features/auth/api';
import { useChosenChild } from '@/features/child/store';

export type SessionStatus =
  | 'loading'
  | 'signedOut'
  | 'signedIn'
  /** A saved sign-in, but the server cannot be reached. */
  | 'offline';

const END_MESSAGES: Record<SessionEndReason, string> = {
  expired: 'Please sign in again.',
  disabled: 'Your account has been switched off. Ask your school.',
  school: 'Your school cannot use the app right now.',
  noChild: 'No child of yours studies at this school now.',
};

interface SessionState {
  status: SessionStatus;
  user: AuthUser | null;
  tenant: Tenant | null;
  /** Said on the sign-in page after the app signed the person out. */
  notice: string | null;
  restore: () => Promise<void>;
  /** Reads again what this parent may see, without leaving the open page. */
  refreshMe: () => Promise<void>;
  signIn: (session: Session) => Promise<void>;
  /** Another school of the same number, without a new code; the school left is signed out. */
  switchSchool: (tenantId: string) => Promise<void>;
  signOut: () => Promise<void>;
  end: (reason: SessionEndReason) => void;
}

function forget() {
  disconnectLive();
  queryClient.clear();
  useChosenChild.getState().choose(null);
}

export const useSession = create<SessionState>((set, get) => {
  const signedOut = (notice: string | null) => {
    forget();
    set({ status: 'signedOut', user: null, tenant: null, notice });
  };
  const enter = (me: Me) =>
    set({
      status: 'signedIn',
      user: me.user,
      tenant: me.tenant,
      notice: null,
    });

  return {
    status: 'loading',
    user: null,
    tenant: null,
    notice: null,

    async restore() {
      set({ status: 'loading' });
      if (!(await tokenStorage.readAccessToken())) {
        signedOut(get().notice);
        return;
      }
      try {
        enter(await authApi.me());
      } catch (e) {
        // A refused session was already ended by the HTTP client.
        if (!(await tokenStorage.readAccessToken())) {
          return;
        }
        set({ status: 'offline', notice: apiErrorMessage(e) });
      }
    },

    async refreshMe() {
      try {
        const me = await authApi.me();
        // Signed out while the answer was on its way: stay signed out.
        if (get().status !== 'signedIn') {
          return;
        }
        // What was read under the old permissions is not to be shown under the new ones.
        if (String(me.user.permissions) !== String(get().user?.permissions)) {
          queryClient.removeQueries();
        }
        enter(me);
      } catch {
        // A refused session is ended by the HTTP client; anything else keeps what is known.
      }
    },

    async signIn(session) {
      await tokenStorage.writeTokens(session.accessToken, session.refreshToken);
      enter({ user: session.user, tenant: session.tenant });
    },

    async switchSchool(tenantId) {
      const session = await authApi.switchSchool(tenantId);
      const left = await tokenStorage.readRefreshToken();
      // The pages of the school being left go first, so nothing of it is asked for with the new sign-in.
      set({ status: 'loading' });
      await tokenStorage.writeTokens(session.accessToken, session.refreshToken);
      forget();
      if (left) {
        void authApi.logout(left).catch(() => undefined);
      }
      enter({ user: session.user, tenant: session.tenant });
    },

    async signOut() {
      // While the session still works: this phone stops ringing for this parent.
      await stopPush(true);
      const refreshToken = await tokenStorage.readRefreshToken();
      if (refreshToken) {
        // Signing out works without a network too.
        await authApi.logout(refreshToken).catch(() => undefined);
      }
      await tokenStorage.delete();
      signedOut(null);
    },

    end(reason) {
      // The session is over already: the server cannot be asked, the phone's token is just thrown away.
      void stopPush(false);
      signedOut(END_MESSAGES[reason]);
    },
  };
});
