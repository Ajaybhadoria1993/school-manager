import { useCallback, useMemo } from "react";
import { useGetDaysOffQuery } from "../redux/api/classroomApi";

/**
 * The days without school, for the calendar of a class test or an exam form (2026-12-13: a Sunday or a holiday is not offered, not picked and
 * then refused): of the class, or of the whole school when none is named. `reasonOf(day)` is why ("Sunday", "Weekly off", the holiday's
 * name), undefined on a school day. The server keeps the rule; this only reads it.
 */
export function useDaysOff(classId?: string, skip = false) {
  const res = useGetDaysOffQuery(classId ? { classId } : {}, { skip, refetchOnMountOrArgChange: true });
  const reasons = useMemo(() => new Map((res.currentData?.data.items ?? []).map((d) => [d.date, d.reason])), [res.currentData]);
  return useCallback((day: string) => reasons.get(day), [reasons]);
}

/**
 * The days a class test may not stand on (2026-12-18): no school, an event of the school, or a paper of the class's own exam. The server gives
 * each day its words ("19 Dec has Sports Day"); `wordsOf(day)` is those words with "choose another day", the old no-school line when an older
 * server gave none, undefined on a day the test may stand on.
 */
export function useTestDaysOff(classId?: string, skip = false) {
  const res = useGetDaysOffQuery(classId ? { classId, for: "test" } : {}, { skip, refetchOnMountOrArgChange: true });
  const words = useMemo(
    () => new Map((res.currentData?.data.items ?? []).map((d) => [d.date, d.message ? `${d.message}: choose another day` : noSchool(d.reason)])),
    [res.currentData],
  );
  return useCallback((day: string) => words.get(day), [words]);
}

/** The words under a date that has no school. */
export const noSchool = (reason: string) => `No school that day (${reason}): choose another day`;
