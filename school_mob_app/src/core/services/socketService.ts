/**
 * The live line (backend/src/realtime/socket.ts). It signs in with the current
 * access token; the server only pushes, and nothing is sent that it acts on.
 */
import { io, type Socket } from 'socket.io-client';
import { ApiEndpoints } from '@/core/network/endpoints';
import {
  refreshSession,
  type SessionEndReason,
} from '@/core/network/apiClient';
import { requestContext } from '@/core/network/requestContext';
import { tokenStorage } from '@/core/session/tokenStorage';
import type { ChatMessage } from '@/features/chat/model';

export interface LiveHandlers {
  /** Something was saved in the school: these modules changed. */
  onDataChanged: (areas: string[]) => void;
  /** A notification, or the unread count changed. */
  onNotifications: () => void;
  /** A chat message: one that came to me, or my own from another phone. */
  onChatMessage: (message: ChatMessage) => void;
  /** A conversation was read, somebody was blocked, a message was taken away, or something was reported. */
  onChat: () => void;
  /** This login was switched off or reset, or the school was suspended. */
  onSessionEnded: (reason: SessionEndReason) => void;
  /** The line is back after a break: read again what is on screen. */
  onReconnect: () => void;
}

/** What the server says it signed this person out for, as the sign-in page says it. */
const ENDED: Record<string, SessionEndReason> = {
  suspended: 'school',
  disabled: 'disabled',
  reset: 'reset',
};

const RETRY_MS = [2_000, 5_000, 15_000, 30_000];

let socket: Socket | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

export function connectLive(handlers: LiveHandlers): void {
  disconnectLive();
  const line = io(ApiEndpoints.socketOrigin, {
    path: '/socket.io',
    autoConnect: false,
    transports: ['websocket'],
    auth: cb => {
      void tokenStorage
        .readAccessToken()
        .then(token => cb({ token: token ?? '' }));
    },
  });
  socket = line;
  let connectedBefore = false;
  let retries = 0;
  let refreshes = 0;

  const retryLater = () => {
    clearTimeout(timer);
    timer = setTimeout(
      () => socket === line && line.connect(),
      RETRY_MS[Math.min(retries++, RETRY_MS.length - 1)],
    );
  };

  line.on('connect', () => {
    retries = 0;
    refreshes = 0;
    requestContext.socketId = line.id ?? null;
    if (connectedBefore) {
      handlers.onReconnect();
    }
    connectedBefore = true;
  });
  line.on('notification', handlers.onNotifications);
  line.on('notifications:unread', handlers.onNotifications);
  line.on('data:changed', (p?: { areas?: string[]; by?: string | null }) => {
    if (p?.by && p.by === line.id) {
      return;
    }
    handlers.onDataChanged(p?.areas ?? []);
  });
  line.on('chat:message', handlers.onChatMessage);
  line.on('chat:read', handlers.onChat);
  line.on('chat:changed', handlers.onChat);
  line.on('session:ended', (p?: { reason?: string }) =>
    handlers.onSessionEnded(ENDED[p?.reason ?? ''] ?? 'expired'),
  );
  line.on('connect_error', (err: Error) => {
    if (socket !== line) {
      return;
    }
    const code = err.message;
    if (code === 'TOKEN_INVALID' || code === 'TOKEN_MISSING') {
      // Twice refreshed and still refused: leave it to the next request.
      if (++refreshes > 2) {
        return;
      }
      void refreshSession().then(outcome => {
        if (socket !== line) {
          return;
        }
        if (outcome.kind === 'ok') {
          line.connect();
        } else if (outcome.kind === 'unreachable') {
          retryLater();
        }
      });
    } else if (code === 'ACCOUNT_DISABLED' || code.startsWith('TENANT_')) {
      // The next request signs out.
    } else if (!line.active) {
      retryLater();
    }
  });

  line.connect();
}

export function disconnectLive(): void {
  clearTimeout(timer);
  requestContext.socketId = null;
  socket?.removeAllListeners();
  socket?.disconnect();
  socket = null;
}
