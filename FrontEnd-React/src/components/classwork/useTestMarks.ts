import { useMarksDraft } from "../../hooks/useMarksDraft";
import { useGetTestQuery, useSaveMarksMutation } from "../../redux/api/classroomApi";
import { useSave } from "../classes/useSave";

export const markText = (v: string) => v.replace(/[^\d.]/g, "").slice(0, 6);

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
    return !!m && (m.absent !== s.absent || m.marks !== (s.marks === null ? "" : String(s.marks)));
  });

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

  return { res, test, marks, setMarks, over, dirty, send, busy, error };
}
