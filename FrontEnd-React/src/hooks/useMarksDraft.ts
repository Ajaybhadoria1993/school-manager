import { useEffect, useRef, useState } from "react";
import type { MarkLine, MarkPart } from "../types";
import { NO_LINES, savedEntry, type Entry } from "../utils/examMarks";

export type Mark = Entry;
type OnSheet = { id: string; marks: number | null; absent: boolean; grade?: string | null; parts?: MarkPart[] };

/**
 * The marks of a sheet as being typed. The sheet is read again whenever the school saves something (the live screens): a box nobody
 * touched takes the new value, a box being filled in keeps what was typed. `lines`: an exam sheet with a box for each line of the subject.
 */
export function useMarksDraft(students: OnSheet[] | undefined, lines: MarkLine[] = NO_LINES) {
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const read = useRef<Record<string, Mark>>({});

  useEffect(() => {
    if (!students) return;
    const before = read.current;
    const now = Object.fromEntries(students.map((s) => [s.id, savedEntry(s, lines)]));
    read.current = now;
    setMarks((typed) =>
      Object.fromEntries(
        Object.entries(now).map(([id, fresh]) => {
          const mine = typed[id];
          const was = before[id];
          const touched = !!mine && !!was && JSON.stringify(mine) !== JSON.stringify(was);
          return [id, touched ? mine : fresh];
        })
      )
    );
  }, [students, lines]);

  return [marks, setMarks] as const;
}
