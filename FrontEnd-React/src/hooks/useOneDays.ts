import { useRemoveOneDayMutation, useSaveOneDayMutation } from "../redux/api/timetableApi";
import type { OneDayWritten } from "../types";

/** One class period given to a teacher on some dates: the class, the period, the subject and the teacher. */
export interface OneDayAsk {
  classId: string;
  sectionId: string | null;
  period: number;
  subjectId: string;
  teacherId: string;
  dates: string[];
}

/**
 * Dates saved now, taken back if what is saved after them fails (2026-12-26, the owner: "sab save ho ya kuch nahi"): `save` keeps what each call
 * wrote, `takeBack` undoes it (a date made is removed, a date that had another teacher gets them back).
 */
export function useOneDays() {
  const [saveOneDay, { isLoading }] = useSaveOneDayMutation();
  const [removeOneDay] = useRemoveOneDayMutation();
  const made: { ask: OneDayAsk; written: OneDayWritten[] }[] = [];

  async function save(ask: OneDayAsk) {
    const res = await saveOneDay(ask).unwrap();
    made.push({ ask, written: res.data.written ?? [] });
  }

  async function takeBack() {
    for (const { ask, written } of made.splice(0)) {
      for (const w of written) {
        try {
          if (w.before) await saveOneDay({ classId: ask.classId, sectionId: ask.sectionId, date: w.date, period: ask.period, subjectId: ask.subjectId, teacherId: w.before }).unwrap();
          else await removeOneDay(w.id).unwrap();
        } catch {
          // Said by the failure the page shows; nothing more can be done here.
        }
      }
    }
  }

  return { save, takeBack, saving: isLoading };
}
