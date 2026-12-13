import type { Middleware } from "@reduxjs/toolkit";

/**
 * This tab's own saves. The API's "something changed" comes back to the tab that saved too: the slice that did the saving has already
 * read again (the mutation's own tags), so only the other slices are told. `socketId` is how the signal says it was this tab.
 */
let socketId: string | null = null;
export const setSocketId = (id: string | null) => {
  socketId = id;
};
export const getSocketId = () => socketId;

/** How long after a save finished its signal may still arrive. */
const JUST_NOW_MS = 3_000;

const running = new Map<string, number>();
const finished = new Map<string, number>();

export const ownWritesMiddleware: Middleware = () => (next) => (action) => {
  const type = (action as { type?: unknown }).type;
  const match = typeof type === "string" ? /^(\w+)\/executeMutation\/(pending|fulfilled|rejected)$/.exec(type) : null;
  if (match) {
    const [, slice, phase] = match;
    running.set(slice, Math.max(0, (running.get(slice) ?? 0) + (phase === "pending" ? 1 : -1)));
    if (phase !== "pending") finished.set(slice, Date.now());
  }
  return next(action);
};

export const savedHereJustNow = (slice: string) => (running.get(slice) ?? 0) > 0 || Date.now() - (finished.get(slice) ?? -Infinity) < JUST_NOW_MS;
