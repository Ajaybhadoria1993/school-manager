import { createContext, useContext, useEffect, useId, type RefObject } from "react";

/** The strip under the top bar where every page's trail stands (TrailBar), and what the menu knows of the page. */
export interface Trail {
  /** Where a page's own trail (PageBackNav) is drawn. `null` where there is no strip (the dashboard). */
  slot: HTMLElement | null;
  /** The menu's heading and row the page is under ("Finance & transport", "Fees"): said before the page's own steps. */
  place: string[];
  /** The open tab of the page, said last. */
  tab: string | null;
}

/** `null` outside the signed-in shell (a page on its own, a test): the trail then stands inside the page. */
export const TrailContext = createContext<Trail | null>(null);

/** Tells the strip which tab of the page is open; `null` takes it back. */
export const TrailTabContext = createContext<((id: string, label: string | null) => void) | null>(null);

/**
 * The open tab of a page's tabs is the last step of the trail (PageTabs calls it; a page with tabs of its own does too). Not for tabs
 * inside a dialog (`box` is their row): they are not where the person is.
 */
export function useTrailTab(label: string | undefined, box?: RefObject<HTMLElement | null>) {
  const tell = useContext(TrailTabContext);
  const id = useId();
  useEffect(() => {
    if (!tell || !label || box?.current?.closest('[role="dialog"], [role="alertdialog"]')) return;
    tell(id, label);
  }, [tell, id, label, box]);
  // Apart from the above, so a change of tab does not take its place away for a moment.
  useEffect(() => () => tell?.(id, null), [tell, id]);
}
