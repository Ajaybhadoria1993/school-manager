import { useChangeLock } from "../../hooks/useChangeLock";
import { useMarksDraft } from "../../hooks/useMarksDraft";
import { useGetTestQuery, useSaveMarksMutation } from "../../redux/api/classroomApi";
import type { ClassTestDetail } from "../../types";
import { isLocked, mayChangeNow } from "../../utils/changeRequests";
import { useSave } from "../classes/useSave";

export const markText = (v: string) => v.replace(/[^\d.]/g, "").slice(0, 6);

/** What is typed for a child is not what the school has. An absent child is only absent: what is typed in the greyed box does not count. */
const differs = (m: { marks: string; absent: boolean }, s: { marks: number | null; absent: boolean }) =>
  m.absent !== s.absent || (!m.absent && m.marks !== (s.marks === null ? "" : String(s.marks)));

/** One class test with its children and their marks as being typed, and the one Save that sends them all (the marks window and the test's page). */
export function useTestMarks(testId: string) {
  const res = useGetTestQuery(testId);
  const [save] = useSaveMarksMutation();
  const test = res.data?.data;
  const [marks, setMarks] = useMarksDraft(test?.students);
  const { busy, error, run } = useSave(() => undefined);
  const over = test ? Object.values(marks).some((m) => !m.absent && m.marks !== "" && Number(m.marks) > test.maxMarks) : false;
  // Something differs from what the school has: a Save button with nothing to save stays shut.
  const dirty = !!test?.students.some((s) => {
    const m = marks[s.id];
    return !!m && (differs(m, s));
  });

  // 2026-12-29: a child's marks are their giver's to change for 15 minutes; then they take the school admin, or a request the admin accepted.
  const lock = useChangeLock(!!test?.students.some(isLocked));
  const lockOf = (s: ClassTestDetail["students"][number]) => {
    const target = { kind: "test_marks" as const, targetId: testId, part: s.id };
    const state = lock.stateOf(target, isLocked(s));
    return { target, state, open: mayChangeNow(state) };
  };
  const canMark = !!test && (test.canMark ?? test.canWrite);

  function send(onSaved: (average: number | null) => void) {
    if (!test || over) return;
    void run(async () => {
      const saved = (
        await save({
          id: testId,
          // Only what was changed here: a mark the school changed meanwhile is not sent back as it was.
          marks: test.students.flatMap((s) => {
            const m = marks[s.id];
            return m && differs(m, s) ? [{ studentId: s.id, marks: m.absent || m.marks === "" ? null : Number(m.marks), absent: m.absent }] : [];
          }),
        }).unwrap()
      ).data;
      lock.refresh();
      onSaved(saved.average);
    });
  }

  return { res, test, marks, setMarks, over, dirty, send, busy, error, canMark, lockOf };
}
