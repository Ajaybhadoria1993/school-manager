import type { Stale } from "./liveData";

/** Signals that come together (a save and its notification, a bulk upload) are read once. */
const GATHER_MS = 300;
/** In a busy school a screen still reads again at most this often: the API counts each person's requests. */
const GAP_MS = 5_000;

/**
 * Collects what became stale and marks it in one go. A tab nobody is looking at waits until it is looked at.
 */
export function createRefreshQueue(dispatch: (action: { type: string; payload: unknown }) => void) {
  const waiting = new Map<string, { tags: Set<string>; invalidate: Stale[2] }>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last = -Infinity;

  const flush = () => {
    timer = undefined;
    if (document.visibilityState === "hidden") return; // `look` starts it again
    last = Date.now();
    const batch = [...waiting.values()];
    waiting.clear();
    for (const { tags, invalidate } of batch) dispatch(invalidate([...tags]));
  };
  const arm = () => {
    if (timer !== undefined || waiting.size === 0) return;
    timer = setTimeout(flush, Math.max(GATHER_MS, last + GAP_MS - Date.now()));
  };
  const look = () => {
    if (document.visibilityState !== "hidden") arm();
  };
  document.addEventListener("visibilitychange", look);

  return {
    add(stale: Stale[]) {
      for (const [slice, tags, invalidate] of stale) {
        const entry = waiting.get(slice) ?? { tags: new Set<string>(), invalidate };
        for (const tag of tags) entry.tags.add(tag);
        waiting.set(slice, entry);
      }
      arm();
    },
    stop() {
      clearTimeout(timer);
      waiting.clear();
      document.removeEventListener("visibilitychange", look);
    },
  };
}
