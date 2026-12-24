import { useState, type ReactNode } from "react";
import { useShowProblem } from "./useShowProblem";

/**
 * A Save that is never switched off for something missing or wrong (2026-12-24, the owner). `problem` is what is wrong now (null: nothing).
 * `guard(go)` is the press: with a problem it opens the message (`message`, put it where the person is looking, next to what is wrong), brings it to the
 * middle of the screen and shakes it; without one it runs `go`. The message appears only after Save was pressed once, so an empty form is not red
 * before anyone has touched it, and it goes when the problem does.
 */
export function useGuardedSave(problem: string | null | undefined, id: string): { guard: (go: () => void) => () => void; message: ReactNode } {
  const show = useShowProblem();
  const [tried, setTried] = useState(false);
  const guard = (go: () => void) => () => {
    if (problem) {
      setTried(true);
      show(id);
    } else go();
  };
  const message =
    tried && problem ? (
      <p id={id} tabIndex={-1} role="alert" className="text-sm font-medium text-danger outline-none">
        {problem}
      </p>
    ) : null;
  return { guard, message };
}
