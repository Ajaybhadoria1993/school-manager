import { useState } from "react";
import type { TimingClash } from "../../types";

/**
 * The clashes of a refusal not yet fixed. Kept by whoever holds the refusal, so what is fixed stays fixed when the list is off the screen (another
 * tab). A new refusal (another array) starts from its own list.
 */
export function useClashesLeft(clashes: TimingClash[]): [TimingClash[], (left: TimingClash[]) => void] {
  const [kept, setKept] = useState<{ of: TimingClash[]; left: TimingClash[] } | null>(null);
  return [kept && kept.of === clashes ? kept.left : clashes, (left) => setKept({ of: clashes, left })];
}
