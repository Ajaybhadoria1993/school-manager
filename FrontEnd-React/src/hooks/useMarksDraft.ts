import { useEffect, useRef, useState } from "react";

export type Mark = { marks: string; absent: boolean };
type OnSheet = { id: string; marks: number | null; absent: boolean };

const asTyped = (s: OnSheet): Mark => ({ marks: s.marks === null ? "" : String(s.marks), absent: s.absent });

/**
 * The marks of a sheet as being typed. The sheet is read again whenever the school saves something (the live screens): a box nobody
 * touched takes the new value, a box being filled in keeps what was typed.
 */
export function useMarksDraft(students: OnSheet[] | undefined) {
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const read = useRef<Record<string, Mark>>({});

  useEffect(() => {
    if (!students) return;
    const before = read.current;
    const now = Object.fromEntries(students.map((s) => [s.id, asTyped(s)]));
    read.current = now;
    setMarks((typed) =>
      Object.fromEntries(
        Object.entries(now).map(([id, fresh]) => {
          const mine = typed[id];
          const was = before[id];
          const touched = !!mine && !!was && (mine.marks !== was.marks || mine.absent !== was.absent);
          return [id, touched ? mine : fresh];
        })
      )
    );
  }, [students]);

  return [marks, setMarks] as const;
}
