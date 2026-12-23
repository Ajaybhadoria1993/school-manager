import { useMarksDraft } from "../../hooks/useMarksDraft";
import { useGetTestQuery, useSaveMarksMutation } from "../../redux/api/classroomApi";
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

  // 2026-12-18: marks go in once and may change twice. A child's mark already in is one the school has (a number or absent).
  const entered = (s: { marks: number | null; absent: boolean }) => s.absent || s.marks !== null;
  const hasEntered = !!test?.students.some(entered);
  /** Save would change a mark that is already in: it uses one of the changes. */
  const changing = !!test?.students.some((s) => {
    const m = marks[s.id];
    return entered(s) && !!m && (differs(m, s));
  });
  /** The marks are final: a child's mark that is in cannot be typed over; one that is still empty can be filled. */
  const frozen = (id: string) => {
    const s = test?.students.find((x) => x.id === id);
    return !!test?.locked && !!s && entered(s);
  };

  function send(onSaved: (average: number | null) => void) {
    if (!test || over) return;
    void run(async () => {
      const saved = (
        await save({
          id: testId,
          marks: test.students.map((s) => {
            const m = marks[s.id] ?? { marks: "", absent: false };
            return { studentId: s.id, marks: m.absent || m.marks === "" ? null : Number(m.marks), absent: m.absent };
          }),
        }).unwrap()
      ).data;
      onSaved(saved.average);
    });
  }

  return { res, test, marks, setMarks, over, dirty, send, busy, error, hasEntered, changing, frozen };
}
