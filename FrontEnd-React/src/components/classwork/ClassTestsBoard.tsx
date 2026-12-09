import { useState } from "react";
import { ClipboardCheck, Eye, Plus, Trash2 } from "lucide-react";
import { Button as HeroButton } from "@heroui/react";
import { useGetAllTestsQuery, useRemoveTestMutation } from "../../redux/api/classroomApi";
import type { ClassTestRow } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { shortDay } from "../../utils/calendar";
import { classesOfTests, filterTests, TEST_FILTER_OPTIONS, TEST_STATUS_LABEL, testStatus, type TestStatus } from "../../utils/classTests";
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
import { AddTestDialog, MarksDialog } from "./TestsPanel";

const TONE: Record<TestStatus, "info" | "warning" | "success"> = { coming: "info", due: "warning", in: "success" };
const ALL = "all";

/**
 * Class tests (2026-12-09, the owner: "exam management decide karti hai, lekin class test / unit test teacher par: 18 Dec ko apni class mein test lena
 * ho to bana saku; class teacher, admin aur jo teacher le raha hai sabko pata ho; admin side bhi ek tab, wahan bhi number daal paye; bacche ka performance
 * har koi dekh paye"): the tab of the Result pages (a teacher's and the school's). A teacher **Adds a test** for a class and subject of theirs; the class
 * teacher, the school and the class's parents are told. Every test of the classes the person holds or teaches in (all of them for the school) is here with
 * its class, who set it, its day and where its marks stand. Only the teacher of the subject sets a test, enters its marks and takes it away (2026-12-09,
 * the owner: "test to subject teacher hi banati hai"); the class teacher and the school read it. The list of the class's children is there from the day the test
 * is set (View list); the marks boxes come once the test is held. A filter by class and by status (Coming / Marks due / Marks in).
 */
export function ClassTestsBoard() {
  const res = useGetAllTestsQuery(undefined, { refetchOnMountOrArgChange: true });
  const [remove, { isLoading: removing }] = useRemoveTestMutation();
  const [classKey, setClassKey] = useState(ALL);
  const [status, setStatus] = useState(ALL);
  const [adding, setAdding] = useState(false);
  const [marking, setMarking] = useState<{ id: string; readOnly: boolean; held: boolean } | null>(null);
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
        <div className="grid gap-3 lg:grid-cols-2">
          {shown.map((t) => {
            const state = testStatus(t, today);
            return (
              <article key={t.id} aria-label={`${t.subjectName}: ${t.topic}, ${t.label}`} className="space-y-3 rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-card">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-foreground">
                      {t.subjectName}: {t.topic}
                    </p>
                    <p className="text-sm text-foreground-muted">
                      {t.label} · {shortDay(t.date)} · out of {t.maxMarks}
                    </p>
                    <p className="text-xs text-foreground-muted">{`Set by ${t.by}`}</p>
                  </div>
                  <Badge tone={TONE[state]}>{state === "in" && t.average !== null ? `Average ${t.average}%` : TEST_STATUS_LABEL[state]}</Badge>
                </div>
                {state !== "coming" && <p className="text-sm text-foreground-muted">{`${t.marked} of ${t.children} marked`}</p>}
                <div className="flex flex-wrap gap-2">
                  {state === "coming" ? (
                    <Button size="sm" variant="outline" onClick={() => setMarking({ id: t.id, readOnly: true, held: false })}>
                      <Eye className="size-4" aria-hidden />
                      View list
                    </Button>
                  ) : t.canWrite ? (
                    <Button size="sm" variant={state === "in" ? "outline" : "primary"} onClick={() => setMarking({ id: t.id, readOnly: false, held: true })}>
                      <ClipboardCheck className="size-4" aria-hidden />
                      {state === "in" ? "Change marks" : "Enter marks"}
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => setMarking({ id: t.id, readOnly: true, held: true })}>
                      <Eye className="size-4" aria-hidden />
                      View marks
                    </Button>
                  )}
                  {t.canWrite && (
                    <Button size="sm" variant="ghost" aria-label={`Take away ${t.subjectName}: ${t.topic}, ${t.label}`} className="hover:text-danger" onClick={() => setAsking(t)}>
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {adding && (
        <AddTestDialog
          units={units}
          onClose={() => setAdding(false)}
          onAdded={(t) => {
            setAdding(false);
            result.done("Test added", `${t.subjectName}: ${t.topic} on ${shortDay(t.date)}. The class teacher, the school and the parents of the class are told.`);
          }}
        />
      )}
      {marking && (
        <MarksDialog
          testId={marking.id}
          readOnly={marking.readOnly}
          held={marking.held}
          onClose={() => setMarking(null)}
          onSaved={(average) => {
            setMarking(null);
            result.done("Marks saved", average === null ? "Parents see their child's marks." : `The class average is ${average}%. Parents see their child's marks.`);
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
          <p className="text-sm text-foreground">Its marks go with it.</p>
        </AppModal>
      )}
      {result.modal}
    </section>
  );
}
