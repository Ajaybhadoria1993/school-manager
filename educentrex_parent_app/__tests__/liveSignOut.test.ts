import { connectLive, disconnectLive } from '@/core/services/socketService';

/** Signed out by the server (a school suspended, a login switched off): the app is told why at once. */

const mockHandlers = new Map<string, (payload?: unknown) => void>();
jest.mock('socket.io-client', () => ({
  io: () => ({
    on: (event: string, fn: (payload?: unknown) => void) =>
      mockHandlers.set(event, fn),
    connect: () => undefined,
    disconnect: () => undefined,
    removeAllListeners: () => undefined,
  }),
}));

test.each([
  ['suspended', 'school'],
  ['disabled', 'disabled'],
  ['reset', 'expired'],
])('a sign-out for "%s" says "%s"', (reason, shown) => {
  const onSessionEnded = jest.fn();
  connectLive({ onSessionEnded } as never);
  mockHandlers.get('session:ended')?.({ reason });
  expect(onSessionEnded).toHaveBeenCalledWith(shown);
  disconnectLive();
});
