import { useSyncExternalStore } from "react";

const listen = (changed: () => void) => {
  document.addEventListener("visibilitychange", changed);
  return () => document.removeEventListener("visibilitychange", changed);
};

/** Whether this tab is in front of the person: not behind another tab, and the window not minimised. */
export const usePageVisible = () => useSyncExternalStore(listen, () => document.visibilityState === "visible");
