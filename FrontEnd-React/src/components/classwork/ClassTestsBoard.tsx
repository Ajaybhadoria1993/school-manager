import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { ChevronRight, ClipboardCheck, Pencil, Plus, Trash2 } from "lucide-react";
import { Button as HeroButton } from "@heroui/react";
import { useGetAllTestsQuery, useRemoveTestMutation } from "../../redux/api/classroomApi";
import type { ClassTestRow } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { shortDay } from "../../utils/calendar";
import { classesOfTests, filterTests, hasMarks, TEST_FILTER_OPTIONS, TEST_STATUS_LABEL, testStatus, type TestStatus } from "../../utils/classTests";
import { RESULT_TABLE, weekdayDay } from "../../utils/exams";
import { todayInIndia } from "../../utils/students";
import { AppModal } from "../ui/AppModal";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { ChipPicker } from "../ui/ChipPicker";
import { Field } from "../ui/Field";
import { useResultModal } from "../ui/ResultModal";
import { SearchSelect } from "../ui/SearchSelect";
import { Skeleton } from "../ui/Skeleton";
import { ClassTag } from "./ClassTag";
import { TestDialog } from "./TestsPanel";

const TONE: Record<TestStatus, "info" | "warning" | "success"> = { coming: "info", due: "warning", in: "success" };
const ALL = "all";

/**
 * Class tests (2026-12-09, the owner: "exam management decide karti hai, lekin class test / unit test teacher par: 18 Dec ko apni class mein test lena
 * ho to bana saku; class teacher, admin aur jo teacher le raha hai sabko pata ho; admin side bhi ek tab, wahan bhi number daal paye; bacche ka performance
 * har koi dekh paye"): the Class tests page (a teacher's and the school's; a tab of Result until 2026-12-11). A teacher **Adds a test** for a class and subject of theirs; the class
 * teacher, the school and the class's parents are told. Every test of the classes the person holds or teaches in (all of them for the school) is here with
 * its class, who set it, its day and where its marks stand. Only the teacher of the subject sets a test, enters its marks and takes it away (2026-12-09,
 * the owner: "test to subject teacher hi banati hai"); the class teacher and the school read it. The teacher can change a test's day, topic and marks
 * (2026-12-13), and take it away only while it has no marks. The list of the class's children is there from the day the test
 * is set; the marks boxes come once the test is held. A filter by class and by status (Coming / Marks due / Marks in).
 * A table since 2027-01-01 (the owner: class, teacher and day at a glance); a click on a row opens the test's own page (2026-12-11, `ClassTestPage`).
 */
export function ClassTestsBoard() {
  const res = useGetAllTestsQuery(undefined, { refetchOnMountOrArgChange: true });
  const [remove, { isLoading: removing }] = useRemoveTestMutation();
  const [classKey, setClassKey] = useState(ALL);
  const [status, setStatus] = useState(ALL);
  const [adding, setAdding] = useState(false);
  const [changing, setChanging] = useState<ClassTestRow | null>(null);
  // A test opens on a page of its own (2026-12-11), under this one.
  const navigate = useNavigate();
  const [asking, setAsking] = useState<ClassTestRow | null>(null);
  const result = useResultModal();
  const today = todayInIndia();
  const items = res.currentData?.data.items;
  const units = res.currentData?.data.classes ?? [];

  async function confirmRemove() {
    if (!asking) return;
    try {
      await remove(asking.id).unwrap();
      result.done("Test taken away", `${asking.subjectName}: ${asking.topic} is not on the list any more.`);
    } catch (err) {
      result.failed("Could not take it away", getApiError(err)?.message ?? "Please try again.");
    }
    setAsking(null);
  }

  if (!items) {
    return res.error && !res.isFetching ? (
      <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the class tests."}</Card>
    ) : (
      <Skeleton className="h-64 rounded-2xl" />
    );
  }

  const classes = classesOfTests(items);
  const shown = filterTests(items, today, classKey, status);

  return (
    <section aria-label="Class tests" className="space-y-4">
      <div data-filters className="flex flex-wrap items-end gap-x-4 gap-y-3">
        {classes.length > 1 && (
          <Field id="tests-class" label="Class" quiet className="w-full sm:w-56">
            <SearchSelect id="tests-class" value={classKey} onChange={setClassKey} options={[{ value: ALL, label: "All classes" }, ...classes]} />
          </Field>
        )}
        <Field id="tests-status" label="Status" quiet>
          <ChipPicker label="Status" value={status} onChange={setStatus} options={TEST_FILTER_OPTIONS} />
        </Field>
        {units.length > 0 && (
          <Button className="ml-auto" onClick={() => setAdding(true)}>
            <Plus className="size-4" aria-hidden />
            Add a test
          </Button>
        )}
      </div>

      {items.length === 0 ? (
        <Card className="px-5 py-12 text-center text-sm font-semibold text-foreground-muted">No class test yet</Card>
      ) : shown.length === 0 ? (
        <Card className="px-5 py-12 text-center text-sm font-semibold text-foreground-muted">No test here</Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table aria-label="Class tests" className={`${RESULT_TABLE} min-w-[56rem]`}>
              <thead className="bg-surface-muted/50">
                <tr className="text-xs font-bold uppercase tracking-wide text-foreground-muted">
                  <th scope="col" className="px-5 py-3">Class</th>
                  <th scope="col" className="px-4 py-3">Test</th>
                  <th scope="col" className="px-4 py-3">Date</th>
                  <th scope="col" className="px-4 py-3">Teacher</th>
                  <th scope="col" className="px-4 py-3">Out of</th>
                  <th scope="col" className="px-4 py-3">Marks given</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((t) => {
                  const state = testStatus(t, today);
                  return (
                    // The whole row opens the test (2027-01-01, the owner); the test's name is the link for the keyboard.
                    <tr key={t.id} aria-label={`${t.subjectName}: ${t.topic}, ${t.label}`} onClick={() => void navigate(t.id)} className="group cursor-pointer transition-colors hover:bg-surface-muted/40">
                      <td className="whitespace-nowrap px-5 py-3">
                        <ClassTag>{t.label}</ClassTag>
                      </td>
                      <td className="px-4 py-3">
                        <Link to={t.id} onClick={(e) => e.stopPropagation()} className="font-bold text-foreground group-hover:underline">
                          {t.subjectName}: {t.topic}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-foreground">
                        <span className="block font-semibold">{t.date === today ? "Today" : weekdayDay(t.date)}</span>
                        {t.holiday && <Badge tone="warning">Holiday: {t.holiday}</Badge>}
                      </td>
                      <td className="px-4 py-3 text-foreground">{t.by}</td>
                      <td className="px-4 py-3 text-foreground">{t.maxMarks}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-foreground">{state === "coming" ? "–" : `${t.marked} of ${t.children}`}</td>
                      <td className="px-4 py-2">
                        <span className="flex items-center justify-between gap-3">
                          <Badge tone={TONE[state]}>{state === "in" && t.average !== null ? `Average ${t.average}%` : TEST_STATUS_LABEL[state]}</Badge>
                          <span className="flex items-center gap-1">
                            {t.canWrite && (
                              // The row's own click is not theirs.
                              <span className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                                {state !== "coming" && (
                                  <Button size="sm" variant={state === "in" ? "outline" : "primary"} onClick={() => void navigate(t.id)}>
                                    <ClipboardCheck className="size-4" aria-hidden />
                                    {state === "in" ? "Change marks" : "Enter marks"}
                                  </Button>
                                )}
                                {t.detailsOpen !== false && (
                                  <Button size="sm" variant="ghost" aria-label={`Change ${t.subjectName}: ${t.topic}, ${t.label}`} onClick={() => setChanging(t)}>
                                    <Pencil className="size-4" aria-hidden />
                                  </Button>
                                )}
                                {!hasMarks(t) && (
                                  <Button size="sm" variant="ghost" aria-label={`Take away ${t.subjectName}: ${t.topic}, ${t.label}`} className="hover:text-danger" onClick={() => setAsking(t)}>
                                    <Trash2 className="size-4" aria-hidden />
                                  </Button>
                                )}
                              </span>
                            )}
                            <ChevronRight className="size-4 shrink-0 text-foreground-muted group-hover:text-primary-deep" aria-hidden />
                          </span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {adding && (
        <TestDialog
          units={units}
          onClose={() => setAdding(false)}
          onSaved={(t) => {
            setAdding(false);
            result.done("Test added", `${t.subjectName}: ${t.topic} on ${shortDay(t.date)}. The class teacher, the school and the parents of the class are told.`);
          }}
        />
      )}
      {changing && (
        <TestDialog
          test={changing}
          testClassId={changing.classId}
          onClose={() => setChanging(null)}
          onSaved={(t) => {
            setChanging(null);
            result.done("Test changed", `${t.subjectName}: ${t.topic} on ${shortDay(t.date)}.`);
          }}
        />
      )}
      {asking && (
        <AppModal
          title={`Take away ${asking.subjectName}: ${asking.topic}?`}
          icon={Trash2}
          tone="danger"
          size="sm"
          busy={removing}
          onClose={() => setAsking(null)}
          footer={
            <>
              <HeroButton variant="secondary" onPress={() => setAsking(null)} isDisabled={removing}>
                Cancel
              </HeroButton>
              <HeroButton variant="danger" isPending={removing} onPress={() => void confirmRemove()}>
                Take away
              </HeroButton>
            </>
          }
        >
          <p className="text-sm text-foreground">The class teacher, the school and the parents of the class are told.</p>
        </AppModal>
      )}
      {result.modal}
    </section>
  );
}
