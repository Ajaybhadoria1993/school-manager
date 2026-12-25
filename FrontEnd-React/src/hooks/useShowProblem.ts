import { useCallback, useEffect, useState } from "react";
import { showProblem } from "../utils/showFirstProblem";

/**
 * For a Save that stays on while something is wrong (2026-12-24, the owner: "Save disable mat rakho; error ho to wahan le jao aur message hilao"):
 * `show("id")` brings the message with that id to the middle of the screen and shakes it. It runs after the page is drawn again, so a message
 * that only appears because Save was pressed (a state set in the same click) is there to be found; every call runs, also for the same id twice.
 */
export function useShowProblem(): (id: string) => void {
  const [ask, setAsk] = useState<{ id: string } | null>(null);
  useEffect(() => {
    if (ask) showProblem(ask.id);
  }, [ask]);
  return useCallback((id: string) => setAsk({ id }), []);
}
