/**
 * Who is signed in. Starting, signing in and signing out all go through here, so
 * tokens, cached reads and the live line are always cleared together.
 */
import { create } from 'zustand';
import { authApi, type Session } from '@/features/auth/api';
import {
  apiErrorMessage,
  errorCode,
  type SessionEndReason,
} from '@/core/network/apiClient';
import { requestContext } from '@/core/network/requestContext';
import { queryClient } from '@/core/query/queryClient';
import { stopPush } from '@/core/services/pushService';
import { disconnectLive } from '@/core/services/socketService';
import { tokenStorage } from '@/core/session/tokenStorage';
import type { AuthUser, Me, Tenant } from '@/core/session/types';
import { prefs } from '@/core/storage/prefs';
import { appRefusal } from '@/core/utils/permissions';
import { tripApi } from '@/features/trip/api';
import { tracker } from '@/features/trip/tracker';

const MEDIUM_KEY = 'school_medium_id';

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
  replaced: 'You signed in on another device, so you were signed out here.',
  reset:
    'Your school reset this login. Set a new password from the invitation email.',
};

interface SessionState {
  status: SessionStatus;
  user: AuthUser | null;
  tenant: Tenant | null;
  mediumId: string | null;
  /** Said on the sign-in page after the app signed the person out. */
  notice: string | null;
  restore: () => Promise<void>;
  /**
   * Reads who is signed in again (what they may do, their name and role, the school's name and feature switches); nothing changes when it
   * is all the same.
   */
  readAgain: () => Promise<void>;
  signIn: (identifier: string, password: string) => Promise<void>;
  /** "Continue with Google": `credential` is the ID token Google gave the phone. */
  signInWithGoogle: (credential: string) => Promise<void>;
  signOut: () => Promise<void>;
  end: (reason: SessionEndReason) => void;
  chooseMedium: (id: string | null) => Promise<void>;
}

function forget() {
  // Signed out: this phone stops sharing where it is.
  void tracker.stop();
  disconnectLive();
  queryClient.clear();
  requestContext.mediumId = null;
}

export const useSession = create<SessionState>((set, get) => {
  const signedOut = (notice: string | null) => {
    forget();
    set({
      status: 'signedOut',
      user: null,
      tenant: null,
      mediumId: null,
      notice,
    });
  };

  /** A password or Google sign-in worked: the same checks and the same start for both. */
  const begin = async (session: Session) => {
    const refusal = appRefusal(session.user, session.tenant?.approvalStatus);
    if (refusal) {
      await authApi.logout(session.refreshToken).catch(() => undefined);
      throw new Error(refusal);
    }
    await tokenStorage.writeTokens(session.accessToken, session.refreshToken);
    await enter({ user: session.user, tenant: session.tenant });
  };

  const enter = async (me: Me) => {
    const saved = await prefs.getString(MEDIUM_KEY);
    const mediumId = me.tenant?.mediums?.some(m => m.id === saved)
      ? saved
      : null;
    requestContext.mediumId = mediumId;
    set({
      status: 'signedIn',
      user: me.user,
      tenant: me.tenant,
      mediumId,
      notice: null,
    });
  };

  return {
    status: 'loading',
    user: null,
    tenant: null,
    mediumId: null,
    notice: null,

    async restore() {
      set({ status: 'loading' });
      if (!(await tokenStorage.readAccessToken())) {
        signedOut(get().notice);
        return;
      }
      try {
        const me = await authApi.me();
        const refusal = appRefusal(me.user, me.tenant?.approvalStatus);
        if (refusal) {
          await tokenStorage.delete();
          signedOut(refusal);
          return;
        }
        await enter(me);
      } catch (e) {
        // A refused session was already ended by the HTTP client.
        if (!(await tokenStorage.readAccessToken())) {
          return;
        }
        if (errorCode(e) === 'MEDIUM_NOT_FOUND') {
          await prefs.remove(MEDIUM_KEY);
          requestContext.mediumId = null;
        }
        set({ status: 'offline', notice: apiErrorMessage(e) });
      }
    },

    async readAgain() {
      const side = get().mediumId;
      const me = await authApi.me().catch(() => null);
      const { status, user, tenant, mediumId } = get();
      // Moved to another board or branch meanwhile: this answer is about the one left behind.
      if (!me?.user || !me.tenant || status !== 'signedIn' || mediumId !== side) {
        return;
      }
      if (JSON.stringify([me.user, me.tenant]) !== JSON.stringify([user, tenant])) {
        set({ user: me.user, tenant: me.tenant });
      }
    },

    async signIn(identifier, password) {
      await begin(await authApi.login(identifier, password));
    },

    async signInWithGoogle(credential) {
      await begin(await authApi.googleLogin(credential));
    },

    async signOut() {
      // While the session still works: this phone stops ringing for this person.
      await stopPush(true);
      // A running trip ends with the sign-out, while this login can still tell the school.
      if ((await tracker.status())?.running) {
        await tripApi.end().catch(() => undefined);
      }
      const refreshToken = await tokenStorage.readRefreshToken();
      if (refreshToken) {
        // Signing out works without a network too.
        await authApi.logout(refreshToken).catch(() => undefined);
      }
      await tokenStorage.delete();
      await prefs.remove(MEDIUM_KEY);
      signedOut(null);
    },

    end(reason) {
      // The session is over already: the server cannot be asked, the phone's token is just thrown away.
      void stopPush(false);
      signedOut(END_MESSAGES[reason]);
    },

    async chooseMedium(id) {
      if (id) {
        await prefs.setString(MEDIUM_KEY, id);
      } else {
        await prefs.remove(MEDIUM_KEY);
      }
      requestContext.mediumId = id;
      set({ mediumId: id });
      // Another board or branch: everything on screen is read again.
      // What the person may do can differ there, so the session is read again too.
      await Promise.all([queryClient.resetQueries(), get().readAgain()]);
    },
  };
});

/** For pages that only exist while someone is signed in. */
export function useUser(): AuthUser {
  const user = useSession(s => s.user);
  if (!user) {
    throw new Error('No one is signed in');
  }
  return user;
}
