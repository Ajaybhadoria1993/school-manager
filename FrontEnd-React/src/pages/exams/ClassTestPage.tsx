import { Save } from "lucide-react";
import { useLocation, useParams } from "react-router";
import { markText, useTestMarks } from "../../components/classwork/useTestMarks";
import { ChangeTill } from "../../components/requests/ChangeTill";
import { LockedActions } from "../../components/requests/LockedActions";
import { MarkHistory } from "../../components/requests/MarkHistory";
import { useConfirmUpload } from "../../components/requests/useConfirmUpload";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { useResultModal } from "../../components/ui/ResultModal";
import { Skeleton } from "../../components/ui/Skeleton";
import { getApiError } from "../../utils/apiErrors";
import { shortDay } from "../../utils/calendar";
import { TEST_STATUS_LABEL, testStatus } from "../../utils/classTests";
import { RESULT_TABLE, weekdayDay } from "../../utils/exams";
import { todayInIndia } from "../../utils/students";
import { LeaveGuard } from "../../components/ui/LeaveGuard";

const TONE = { coming: "info", due: "warning", in: "success" } as const;

/**
 * One class test (`/class-tests/:testId`, the school's `/school/class-tests/:testId`; 2026-12-11, the owner: "jese hi click karu to next page par navigate karo
 * aur wahan student aur unke marks daal paau"): the class's children with their marks. The subject's teacher writes them here once the test day has come, with
 * one Save (theirs to change for 15 minutes, then with an accepted request); the school admin changes marks that are in; the class teacher only reads; before the day there are the names alone.
 */
export default function ClassTestPage() {
  const { testId = "" } = useParams();
  const { pathname } = useLocation();
  const { res, test, marks, setMarks, over, dirty, send, busy, error, canMark, lockOf } = useTestMarks(testId);
  const confirm = useConfirmUpload();
  const result = useResultModal();
  const today = todayInIndia();
  const held = !!test && test.date <= today;
  const writable = held && canMark;
  const title = test ? `${test.subjectName}: ${test.topic}` : "Class test";
  const state = test ? testStatus(test, today) : null;

  const saved = (average: number | null) => result.done("Marks saved", average === null ? "Parents see their child's marks." : `The class average is ${average}%. Parents see their child's marks.`);

  return (
    <div className="space-y-6">
      <LeaveGuard when={writable && dirty} />
      <StudentFormHeader
        title={title}
        crumbs={[
          { label: "Dashboard", to: "/dashboard" },
          { label: "Class tests", to: pathname.replace(/\/[^/]+$/, "") },
        ]}
        actions={
          writable && (
            <Button onClick={() => confirm.ask("these marks", () => send(saved), true)} disabled={!dirty || over || busy}>
              <Save className="size-4" aria-hidden />
              Save marks
            </Button>
          )
        }
      />

      {!test ? (
        res.error && !res.isFetching ? (
          <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the test."}</Card>
        ) : (
          <Skeleton className="h-64 rounded-2xl" />
        )
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-foreground-muted">
            <p className="font-semibold">{`${test.label} · ${shortDay(test.date)} · out of ${test.maxMarks} · ${test.students.length} ${test.students.length === 1 ? "child" : "children"}`}</p>
            {state && <Badge tone={TONE[state]}>{state === "in" && test.average !== null ? `Average ${test.average}%` : TEST_STATUS_LABEL[state]}</Badge>}
            {test.holiday && <Badge tone="warning">Holiday: {test.holiday}</Badge>}
            {!held && <p>{`Marks are entered from ${weekdayDay(test.date)}`}</p>}
            {writable && <ChangeTill of={test.students} />}
          </div>
          {over && (
            <p role="alert" className="text-sm font-semibold text-danger">
              Marks are out of {test.maxMarks}
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm font-semibold text-danger">
              {error.message}
            </p>
          )}

          {test.students.length === 0 ? (
            <Card className="px-5 py-12 text-center text-sm font-semibold text-foreground-muted">{`No children in ${test.label} yet`}</Card>
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table aria-label={`Children for ${title}`} className={`${RESULT_TABLE} ${writable ? "min-w-[32rem]" : ""}`}>
                  <thead className="bg-surface-muted/50">
                    <tr className="text-xs font-bold uppercase tracking-wide text-foreground-muted">
                      <th scope="col" className="w-24 px-5 py-3">Roll no.</th>
                      <th scope="col" className="px-4 py-3">Student</th>
                      {held && <th scope="col" className="w-56 px-4 py-3">Marks obtained</th>}
                      {writable && <th scope="col" className="w-28 px-4 py-3">Absent</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {test.students.map((s) => {
                      const m = marks[s.id] ?? { marks: "", absent: false };
                      const { target, state, open } = lockOf(s);
                      return (
                        <tr key={s.id} className="transition-colors hover:bg-surface-muted/40">
                          <td className="px-5 py-2 font-semibold text-foreground">{s.rollNumber ?? "–"}</td>
                          <td className="px-4 py-2">
                            <span className="block font-semibold text-foreground">{s.name}</span>
                            <span className="block text-xs text-foreground-muted">{s.admissionNumber}</span>
                            <span className="flex flex-wrap items-center gap-2">
                              <MarkHistory name={s.name} history={s.history} />
                              {writable && <LockedActions state={state} target={target} label={`Marks of ${s.name}`} />}
                            </span>
                          </td>
                          {held && (
                            <td className="px-4 py-2">
                              {writable ? (
                                <span className="flex items-center gap-2">
                                  <Input
                                    aria-label={`Marks of ${s.name}`}
                                    inputMode="decimal"
                                    className="w-24 text-right"
                                    disabled={m.absent || !open}
                                    aria-invalid={(!m.absent && Number(m.marks) > test.maxMarks) || undefined}
                                    value={m.marks}
                                    onChange={(e) => setMarks((all) => ({ ...all, [s.id]: { marks: markText(e.target.value), absent: false } }))}
                                  />
                                  <span className="text-foreground-muted">{`/ ${test.maxMarks}`}</span>
                                </span>
                              ) : (
                                <span className="font-semibold text-foreground">{s.absent ? "Absent" : s.marks === null ? "–" : `${s.marks} / ${test.maxMarks}`}</span>
                              )}
                            </td>
                          )}
                          {writable && (
                            <td className="px-4 py-2">
                              <input
                                type="checkbox"
                                aria-label={`${s.name} was absent`}
                                checked={m.absent}
                                disabled={!open}
                                onChange={(e) => setMarks((all) => ({ ...all, [s.id]: { ...m, absent: e.target.checked } }))}
                                className="size-4 accent-primary"
                              />
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}
      {confirm.dialog}
      {result.modal}
    </div>
  );
}
