/**
 * The live line (backend/src/realtime/socket.ts): a parent hears of their own notifications, and of being signed out. It signs in with
 * the current access token; the server only pushes.
 */
import { io, type Socket } from 'socket.io-client';
import { refreshSession } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import { requestContext } from '@/core/network/requestContext';
import { tokenStorage } from '@/core/session/tokenStorage';

export interface LiveHandlers {
  /** A notification came, or the line is back after a break: read again what is on screen. */
  onNews: () => void;
  /** This sign-in was switched off or reset by the school. */
  onSessionEnded: () => void;
}

let socket: Socket | null = null;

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
  let refreshes = 0;

  line.on('connect', () => {
    refreshes = 0;
    requestContext.socketId = line.id ?? null;
    if (connectedBefore) {
      handlers.onNews();
    }
    connectedBefore = true;
  });
  line.on('notification', handlers.onNews);
  line.on('session:ended', handlers.onSessionEnded);
  line.on('connect_error', (err: Error) => {
    const stale =
      err.message === 'TOKEN_INVALID' || err.message === 'TOKEN_MISSING';
    // Twice refreshed and still refused: leave it to the next request.
    if (socket !== line || !stale || ++refreshes > 2) {
      return;
    }
    void refreshSession().then(outcome => {
      if (socket === line && outcome.kind === 'ok') {
        line.connect();
      }
    });
  });

  line.connect();
}

export function disconnectLive(): void {
  requestContext.socketId = null;
  socket?.removeAllListeners();
  socket?.disconnect();
  socket = null;
}
