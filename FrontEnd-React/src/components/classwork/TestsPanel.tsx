import { useState } from "react";
import { ClipboardCheck, ClipboardList, Eye, Pencil, Plus, Trash2 } from "lucide-react";
import { Button as HeroButton } from "@heroui/react";
import { useAddTestMutation, useGetTestsQuery, useRemoveTestMutation, useUpdateTestMutation } from "../../redux/api/classroomApi";
import { addDays, DAY_PASSED, dayPassed, shortDay } from "../../utils/calendar";
import { getApiError } from "../../utils/apiErrors";
import { decidesRequests } from "../../utils/changeRequests";
import { hasMarks } from "../../utils/classTests";
import { NO_LINES } from "../../utils/examMarks";
import { useAppSelector } from "../../redux/hooks";
import { useTestDaysOff } from "../../hooks/useDaysOff";
import { onlyDigits } from "../../utils/teachers";
import { todayInIndia } from "../../utils/students";
import type { ClassTestItem, TestUnit } from "../../types";
import { useSave } from "../classes/useSave";
import { AppModal, CancelButton, ModalError } from "../ui/AppModal";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { DateBox } from "../ui/DateBox";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { useResultModal } from "../ui/ResultModal";
import { Select } from "../ui/Select";
import { Skeleton } from "../ui/Skeleton";
import { ChangeTill } from "../requests/ChangeTill";
import { LockedActions } from "../requests/LockedActions";
import { MarkHistory } from "../requests/MarkHistory";
import { useConfirmUpload } from "../requests/useConfirmUpload";
import { markText, useTestMarks } from "./useTestMarks";

const fourDigits = onlyDigits(4);

const unitKey = (u: { classId: string; sectionId: string | null }) => `${u.classId}:${u.sectionId ?? "none"}`;

/** What the server said about one box, when it said it about one. */
function refusedBoxes(details: unknown): Partial<Record<"date" | "topic" | "maxMarks", string>> {
  const list = Array.isArray(details) ? (details as { path?: string; message?: string }[]) : [];
  return Object.fromEntries(list.filter((d) => d.path === "date" || d.path === "topic" || d.path === "maxMarks").map((d) => [d.path, d.message]));
}

/**
 * Add a test: the class (asked only when the teacher may set it for more than one), the subject (the teacher's own), the day (Today / Tomorrow),
 * the topic, out of how many marks. With `test` it changes that one (2026-12-13): the day, the topic and the marks; its class (`testClassId`)
 * and subject stay. A day the class has no school is not offered (`useDaysOff`).
 */
export function TestDialog({ units = [], test, testClassId, onClose, onSaved }: { units?: TestUnit[]; test?: ClassTestItem; testClassId?: string; onClose: () => void; onSaved: (t: ClassTestItem) => void }) {
  const [add] = useAddTestMutation();
  const [update] = useUpdateTestMutation();
  const today = todayInIndia();
  const [unitId, setUnitId] = useState(units[0] ? unitKey(units[0]) : "");
  const unit = units.find((u) => unitKey(u) === unitId) ?? units[0];
  const { classId, sectionId } = unit ?? { classId: "", sectionId: null };
  const subjects = unit?.subjects ?? [];
  const [picked, setPicked] = useState("");
  const subjectId = subjects.some((s) => s.id === picked) ? picked : (subjects[0]?.id ?? "");
  const setSubjectId = setPicked;
  const [date, setDate] = useState(test?.date ?? "");
  const [topic, setTopic] = useState(test?.topic ?? "");
  const [maxMarks, setMaxMarks] = useState(test ? String(test.maxMarks) : "");
  const [tried, setTried] = useState(false);
  const { busy, error, run, clearError } = useSave(() => undefined);
  const out = Number(maxMarks);
  const off = useTestDaysOff(test ? testClassId : classId, !(test ? testClassId : classId));
  // The day a test already stands on may stay (a holiday declared since does not stop its other changes).
  const offDay = (d: string) => (d === test?.date ? undefined : off(d));
  const problems = {
    subject: !test && subjectId === "" ? "Choose the subject" : undefined,
    date: date === "" ? "Choose the test day" : dayPassed(date, today, test?.date) ? DAY_PASSED : offDay(date),
    topic: topic.trim() === "" ? "Write the topic" : undefined,
    maxMarks: !Number.isInteger(out) || out < 1 || out > 1000 ? "1 to 1000" : undefined,
  };
  const refused = refusedBoxes(error?.details);
  const shown = (k: keyof typeof problems) => (tried ? problems[k] : undefined) ?? (k === "subject" ? undefined : refused[k]);
  /** A box written again drops what the server said about the old value. */
  const typed = (set: (v: string) => void) => (v: string) => {
    set(v);
    clearError();
  };

  function send() {
    setTried(true);
    if (Object.values(problems).some(Boolean)) return;
    void run(async () => {
      const body = { date, topic: topic.trim(), maxMarks: out };
      const saved = test ? await update({ id: test.id, ...body }).unwrap() : await add({ classId, sectionId, subjectId, ...body }).unwrap();
      onSaved(saved.data);
    });
  }

  return (
    <AppModal
      title={test ? "Change test" : "Add a test"}
      icon={ClipboardList}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} disabled={busy} />
          <HeroButton variant="primary" isPending={busy} onPress={send}>
            {test ? "Save" : "Add test"}
          </HeroButton>
        </>
      }
    >
      {!test && units.length > 1 && (
        <Field id="test-class" label="Class">
          <Select id="test-class" value={unitId} options={units.map((u) => ({ value: unitKey(u), label: u.label }))} onChange={setUnitId} />
        </Field>
      )}
      {!test && subjects.length > 1 && (
        <Field id="test-subject" label="Subject" error={shown("subject")}>
          <Select id="test-subject" value={subjectId} options={subjects.map((s) => ({ value: s.id, label: s.name }))} onChange={setSubjectId} />
        </Field>
      )}
      <Field id="test-day" label="Test day" error={shown("date")}>
        <DateBox
          id="test-day"
          label="Test day"
          value={date}
          onChange={typed(setDate)}
          unavailable={(d) => dayPassed(d, today, test?.date) || !!offDay(d)}
          invalid={!!shown("date")}
          shortcuts={[
            { label: "Today", value: today },
            { label: "Tomorrow", value: addDays(today, 1) },
            { label: "In a week", value: addDays(today, 7) },
          ].filter((s) => !offDay(s.value))}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_8rem]">
        <Field id="test-topic" label="Topic" error={shown("topic")}>
          <Input id="test-topic" value={topic} maxLength={200} placeholder="Fractions" aria-invalid={shown("topic") ? true : undefined} onChange={(e) => typed(setTopic)(e.target.value)} />
        </Field>
        <Field id="test-max" label="Out of" error={shown("maxMarks")}>
          <Input id="test-max" inputMode="numeric" value={maxMarks} placeholder="20" aria-invalid={shown("maxMarks") ? true : undefined} onChange={(e) => typed(setMaxMarks)(fourDigits(e.target.value))} />
        </Field>
      </div>
      <ModalError message={Object.keys(refused).length > 0 ? null : (error?.message ?? null)} />
    </AppModal>
  );
}

/**
 * Enter marks: each child's marks out of the test's, or a tick for absent; one Save. `held` false (the test day has not come): only the list of the
 * class's children, no marks boxes; the marks are entered once the test is held, by the teacher of the subject; the school admin changes the ones that are in.
 */
export function MarksDialog({ testId, onClose, onSaved, held = true }: { testId: string; onClose: () => void; onSaved: (average: number | null) => void; held?: boolean }) {
  const { test, marks, setMarks, over, dirty, send, busy, error, canMark, lockOf } = useTestMarks(testId);
  const confirm = useConfirmUpload();
  const writes = held && canMark;

  return (
    <AppModal
      title={test ? `${held ? "Marks of" : "Children for"} ${test.subjectName}: ${test.topic}` : "Marks"}
      icon={ClipboardCheck}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} disabled={busy}>
              {writes ? "Cancel" : "Close"}
            </CancelButton>
          {writes && (
            <HeroButton variant="primary" isPending={busy} isDisabled={!dirty || over} onPress={() => confirm.ask("these marks", () => send(onSaved), true)}>
              Save marks
            </HeroButton>
          )}
        </>
      }
    >
      {!test ? (
        <Skeleton className="h-40 rounded-xl" />
      ) : (
        <>
          <p className="text-sm text-foreground-muted">{held ? `Out of ${test.maxMarks}` : `${shortDay(test.date)} · out of ${test.maxMarks} · ${test.students.length} ${test.students.length === 1 ? "child" : "children"}`}</p>
          {writes && <ChangeTill of={test.students} />}
          <ul className="divide-y divide-border rounded-xl border border-border">
            {test.students.map((s) => {
              const m = marks[s.id] ?? { marks: "", absent: false };
              const { target, state, open } = lockOf(s);
              return (
                <li key={s.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-foreground">{s.name}</span>
                    <span className="flex flex-wrap items-center gap-2">
                      <MarkHistory name={s.name} history={s.history} />
                      {writes && <LockedActions state={state} target={target} label={`Marks of ${s.name}`} marks={{ student: s, lines: NO_LINES, grades: [], byGrade: false, outOf: test.maxMarks }} />}
                    </span>
                  </span>
                  {held && (
                    <span className="flex items-center gap-3">
                      <input
                        aria-label={`Marks of ${s.name}`}
                        inputMode="decimal"
                        disabled={m.absent || !writes || !open}
                        value={m.marks}
                        onChange={(e) => setMarks((all) => ({ ...all, [s.id]: { ...m, marks: markText(e.target.value) } }))}
                        className="h-9 w-20 rounded-lg border border-border bg-surface px-2 text-right text-sm focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/15 disabled:bg-surface-muted"
                      />
                      <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-foreground-muted">
                        <input type="checkbox" aria-label={`${s.name} was absent`} disabled={!writes || !open} checked={m.absent} onChange={(e) => setMarks((all) => ({ ...all, [s.id]: { ...m, absent: e.target.checked } }))} className="size-4 accent-primary" />
                        Absent
                      </label>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {over && <p className="text-sm font-semibold text-danger">Marks are out of {test.maxMarks}</p>}
          <ModalError message={error?.message ?? null} />
          {confirm.dialog}
        </>
      )}
    </AppModal>
  );
}

/**
 * A class's tests (docs/parent-teacher-flow.md phase 5): **Add a test** (a window), the coming ones (parents see them), and the held ones
 * with **Enter marks** (a window; saved, a window gives the average). A test can be changed, and taken away (after asking) while it has no
 * marks. Each ends in a window.
 */
export function TestsPanel({ classId, sectionId, subjects }: { classId: string; sectionId: string | null; subjects: { id: string; name: string }[] }) {
  const res = useGetTestsQuery({ classId, sectionId });
  const [remove, { isLoading: removing }] = useRemoveTestMutation();
  const [adding, setAdding] = useState(false);
  const [changing, setChanging] = useState<ClassTestItem | null>(null);
  const [marking, setMarking] = useState<{ id: string; held: boolean } | null>(null);
  const [asking, setAsking] = useState<ClassTestItem | null>(null);
  const result = useResultModal();
  // The school admin changes marks that are in (the subject's teacher gives them).
  const decides = decidesRequests(useAppSelector((state) => state.auth.user));
  const tests = res.data?.data.items;
  const today = todayInIndia();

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

  return (
    <section aria-label="Tests" className="space-y-4">
      {subjects.length > 0 && (
        <Button onClick={() => setAdding(true)}>
          <Plus className="size-4" aria-hidden />
          Add a test
        </Button>
      )}
      {res.isLoading ? (
        <Skeleton className="h-40 rounded-2xl" />
      ) : !tests ? (
        <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the tests."}</Card>
      ) : tests.length === 0 ? (
        <Card className="px-5 py-8 text-center text-sm text-foreground-muted">No test yet</Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {tests.map((t) => (
            <article key={t.id} aria-label={`${t.subjectName}: ${t.topic}`} className="space-y-2 rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-card">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-foreground">
                    {t.subjectName}: {t.topic}
                  </p>
                  <p className="text-sm text-foreground-muted">
                    {shortDay(t.date)} · out of {t.maxMarks}
                  </p>
                  {t.holiday && <Badge tone="warning">Holiday: {t.holiday}</Badge>}
                </div>
                {t.date > today ? <Badge tone="info">Coming</Badge> : hasMarks(t) ? <Badge tone="success">{t.average === null ? "Marks in" : `Average ${t.average}%`}</Badge> : <Badge tone="warning">Marks due</Badge>}
              </div>
              <div className="flex gap-2">
                {t.date > today ? (
                  <Button size="sm" variant="outline" onClick={() => setMarking({ id: t.id, held: false })}>
                    <Eye className="size-4" aria-hidden />
                    View list
                  </Button>
                ) : t.canWrite || (decides && hasMarks(t)) ? (
                  <Button size="sm" variant={hasMarks(t) ? "outline" : "primary"} onClick={() => setMarking({ id: t.id, held: true })}>
                    <ClipboardCheck className="size-4" aria-hidden />
                    {hasMarks(t) ? "Change marks" : "Enter marks"}
                  </Button>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => setMarking({ id: t.id, held: true })}>
                    <Eye className="size-4" aria-hidden />
                    View marks
                  </Button>
                )}
                {t.canWrite && t.detailsOpen !== false && (
                  <Button size="sm" variant="ghost" aria-label={`Change ${t.subjectName}: ${t.topic}`} onClick={() => setChanging(t)}>
                    <Pencil className="size-4" aria-hidden />
                  </Button>
                )}
                {t.canWrite && !hasMarks(t) && (
                  <Button size="sm" variant="ghost" aria-label={`Take away ${t.subjectName}: ${t.topic}`} className="hover:text-danger" onClick={() => setAsking(t)}>
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {adding && (
        <TestDialog
          units={[{ classId, sectionId, label: "", subjects }]}
          onClose={() => setAdding(false)}
          onSaved={(t) => {
            setAdding(false);
            result.done("Test added", `${t.subjectName}: ${t.topic} on ${shortDay(t.date)}. Parents of the class see it coming.`);
          }}
        />
      )}
      {changing && (
        <TestDialog
          test={changing}
          testClassId={classId}
          onClose={() => setChanging(null)}
          onSaved={(t) => {
            setChanging(null);
            result.done("Test changed", `${t.subjectName}: ${t.topic} on ${shortDay(t.date)}.`);
          }}
        />
      )}
      {marking && (
        <MarksDialog
          testId={marking.id}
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
          <p className="text-sm text-foreground">The class teacher, the school and the parents of the class are told.</p>
        </AppModal>
      )}
      {result.modal}
    </section>
  );
}
