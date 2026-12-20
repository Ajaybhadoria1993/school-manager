/**
 * How far the running upload is, for the loader that shows it (components/ui/UploadProgress.tsx).
 * 1 to 99 while the file is being sent and saved; 100 only when the server has said yes.
 */
export interface UploadState {
  percent: number;
  stage: "sending" | "saving" | "done";
}

const DONE_SHOWN_MS = 900;

let state: UploadState | null = null;
let running = 0;
let hideTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function show(next: UploadState | null) {
  state = next;
  listeners.forEach((listener) => listener());
}

export const uploadNow = () => state;

export function subscribeUpload(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Called when an upload starts; tell what it returns how it goes. */
export function startUpload() {
  running += 1;
  clearTimeout(hideTimer);
  show({ percent: 1, stage: "sending" });
  return {
    /** `part`: how much of the file has gone, from 0 to 1. */
    sent(part: number) {
      if (part >= 1) return show({ percent: 99, stage: "saving" });
      show({ percent: Math.min(99, Math.max(1, Math.round(part * 100))), stage: "sending" });
    },
    finish(saved: boolean) {
      running -= 1;
      if (running > 0) return;
      // What went wrong is said by the screen that sent it.
      if (!saved) return show(null);
      show({ percent: 100, stage: "done" });
      hideTimer = setTimeout(() => show(null), DONE_SHOWN_MS);
    },
  };
}
