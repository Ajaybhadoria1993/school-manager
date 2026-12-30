import { useState } from "react";
import type { PromotionOutcome } from "../../../types";

/** With more students than this on the screen the classes start folded: a big school sees its classes first, and opens the one it wants. */
export const OPEN_UP_TO = 60;

/** Which students of a list are shown: all, those of one outcome, or the ones somebody should look at. */
export type Show = "all" | PromotionOutcome | "look";

/** What is looked for in a list. It is kept by whoever shows the list, so that a notice can ask for its students. */
export function useFinder() {
  const [search, setSearch] = useState("");
  const [show, setShow] = useState<Show>("all");
  /** The classes opened or folded by hand; the others go by how many students there are to show. */
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  return {
    search,
    show,
    opened,
    find(next: { search?: string; show?: Show }) {
      if (next.search !== undefined) setSearch(next.search);
      if (next.show !== undefined) setShow(next.show);
      setOpened({});
    },
    fold: (classId: string, open: boolean) => setOpened((now) => ({ ...now, [classId]: open })),
  };
}
