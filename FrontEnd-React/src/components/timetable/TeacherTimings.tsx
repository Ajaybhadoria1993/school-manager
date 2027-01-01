import { TimeBox } from "../ui/TimeBox";
import { clock12 } from "../../utils/clock";
import { useState } from "react";
import { Clock3, Presentation } from "lucide-react";
import { Button as HeroButton } from "@heroui/react";
import { DAY_NAMES } from "../../constants/timetable";
import { useGetTeacherTimingsQuery, useRemoveTeacherTimingMutation, useSaveTeacherTimingMutation } from "../../redux/api/timetableApi";
import type { ClassItem, TeacherTimings } from "../../types";
import { classRange } from "../../utils/academics";
import { getApiError } from "../../utils/apiErrors";
import { teacherLessonProblems, teacherTimingWarnings, usualClassHours } from "../../utils/teacherTiming";
import { dayRange } from "../../utils/timetable";
import { useSave } from "../classes/useSave";
import { AppModal, CancelButton, ModalError } from "../ui/AppModal";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Field } from "../ui/Field";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";
import { useAsk } from "../ui/useAsk";
import { useShowProblem } from "../../hooks/useShowProblem";

type Department = TeacherTimings["departments"][number];
type School = NonNullable<TeacherTimings["school"]>;

/**
 * Teacher Timings tab (2026-12-04): everyone comes and leaves at the school's time unless their department is given its own (Pre-Primary teachers
 * leave early, some stay later). It changes what a teacher's Time table and home show; attendance goes by the school's time as before.
 */
export function TeacherTimingsCard({ classes }: { classes: ClassItem[] }) {
  const res = useGetTeacherTimingsQuery();
  const [changing, setChanging] = useState<string | null>(null);
  const data = res.data?.data;
  if (res.isLoading) return <Skeleton className="h-56 rounded-2xl" />;
  if (!data) return <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the teacher timings."}</Card>;
  const school = data.school;
  if (!school) return <Card className="px-5 py-8 text-center text-sm text-foreground-muted">Set the school's timing first</Card>;
  const open = data.departments.find((d) => d.departmentId === changing);
  // "Classes 6 to 8", "Nursery to UKG", one class by its name.
  const classesOf = (departmentId: string) => {
    const names = classes.filter((c) => c.departmentId === departmentId).sort((a, b) => a.order - b.order).map((c) => c.name);
    return classRange(names) ?? names[0] ?? "No class";
  };

  return (
    <Card className="overflow-hidden pb-1">
      <div className="flex min-w-0 items-start gap-3 px-5 pt-5">
        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <Presentation className="size-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-section-heading">Teacher timings</h2>
          <p className="text-sm text-foreground-muted">{`School time ${clock12(school.start)} to ${clock12(school.end)}`}</p>
        </div>
      </div>
      {data.departments.length === 0 ? (
        <p className="px-5 pb-5 pt-4 text-sm text-foreground-muted">No department yet</p>
      ) : (
        <ul aria-label="Teacher timings of the departments" className="mt-4 grid gap-3 px-5 pb-4 sm:grid-cols-2">
          {data.departments.map((d) => {
            // The school's timing may have moved since (2026-12-29): a teacher's period now outside these hours is said here too, not only in the window.
            const outside = d.timing ? Object.values(teacherLessonProblems(d.timing, d.lessonHours ?? [])).filter((x): x is string => x !== null) : [];
            return (
            <li key={d.departmentId}>
              <section aria-label={`${d.name} teachers`} className="h-full space-y-2.5 rounded-xl border border-border px-4 py-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-foreground">{d.name}</h3>
                    <p className="truncate text-xs text-foreground-muted">{classesOf(d.departmentId)}</p>
                  </div>
                  <Button variant="outline" size="sm" className="shrink-0" onClick={() => setChanging(d.departmentId)}>
                    <Clock3 className="size-4" aria-hidden />
                    Change
                  </Button>
                </div>
                <p className="text-xs text-foreground-muted">
                  {d.name} school time <span className="font-semibold tabular-nums text-foreground">{hoursText(d.classHours ?? [], school)}</span>
                </p>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <Badge tone={d.timing ? "warning" : "neutral"}>{d.timing ? "Own timing" : "Same as school"}</Badge>
                  <p className="text-sm tabular-nums text-foreground">{d.timing ? `${clock12(d.timing.start)} to ${clock12(d.timing.end)} · ${dayRange(d.timing.days)}` : `${clock12(school.start)} to ${clock12(school.end)}`}</p>
                </div>
                {outside.map((line) => (
                  <p key={line} className="text-xs font-medium text-danger">
                    {line}
                  </p>
                ))}
              </section>
            </li>
            );
          })}
        </ul>
      )}
      {open && <TeacherTimingDialog key={open.departmentId} department={open} school={school} schoolDays={data.days} onClose={() => setChanging(null)} />}
    </Card>
  );
}

/** "9:15 AM to 12:00 PM": the hours the department's classes are at school on a usual day (the school's when it has no class). */
function hoursText(classHours: { day: number; start: string; end: string }[], school: School): string {
  const usual = usualClassHours(classHours, school);
  return `${clock12(usual.start)} to ${clock12(usual.end)}`;
}

/** One department's coming and leaving time, starting from what it has now; Same as school takes its own away. */
function TeacherTimingDialog({ department, school, schoolDays, onClose }: { department: Department; school: School; schoolDays: number[]; onClose: () => void }) {
  const { push } = useToast();
  const sure = useAsk();
  const [save] = useSaveTeacherTimingMutation();
  const [remove] = useRemoveTeacherTimingMutation();
  const { busy, error, run, clearError } = useSave(onClose);
  const have = department.timing ?? { start: school.start, end: school.end, days: schoolDays };
  const [form, setForm] = useState(have);
  const changed = JSON.stringify(form) !== JSON.stringify(have);
  const show = useShowProblem();
  // Save stays on while this is wrong (2026-12-24): it takes you to the words.
  const problem = !form.start || !form.end ? "Choose when the teachers come and when they leave" : form.days.length === 0 ? "Choose at least one day" : null;
  // A lesson of a teacher outside these hours, in any week (2026-12-25, the owner: "message aaye, checkbox ho ki change karna hi hai, to phir ho
  // jaye, bas accidentally click na ho"): said, and kept only with the box ticked. Another change of the time asks again.
  const lessons = teacherLessonProblems(form, department.lessonHours ?? []);
  const outside = [lessons.start, lessons.end].filter((m): m is string => m !== null);
  const [anyway, setAnyway] = useState(false);
  const warnings = teacherTimingWarnings(form, department.name, department.classHours ?? [], school, { start: lessons.start !== null, end: lessons.end !== null });
  const edit = (next: Partial<typeof form>) => {
    clearError();
    setAnyway(false);
    setForm((was) => ({ ...was, ...next }));
  };

  return (
    <AppModal
      title={`${department.name} teacher timing`}
      icon={Clock3}
      size="sm"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} disabled={busy} />
          <HeroButton
            variant="primary"
            isPending={busy}
            isDisabled={!changed}
            onPress={() =>
              problem
                ? show("teacher-timing-problem")
                : outside.length > 0 && !anyway
                  ? show("teacher-timing-lessons")
                  : void run(async () => {
                    await save({ departmentId: department.departmentId, ...form, ...(outside.length > 0 ? { anyway: true } : {}) }).unwrap();
                    push("success", `${department.name} teachers: ${clock12(form.start)} to ${clock12(form.end)}`);
                  })
            }
          >
            Save
          </HeroButton>
        </>
      }
    >
      <div className="space-y-4">
        <p className="rounded-lg bg-primary-soft/60 px-3 py-2 text-sm text-foreground-muted">
          {department.name} school time <span className="font-semibold tabular-nums text-foreground">{hoursText(department.classHours ?? [], school)}</span>
        </p>
        <div className="flex flex-wrap gap-x-5 gap-y-3">
          <Field quiet id="teacher-timing-start" label="Comes at">
            <TimeBox id="teacher-timing-start" label="Comes at" value={form.start} onChange={(start) => edit({ start })} />
          </Field>
          <Field quiet id="teacher-timing-end" label="Leaves at">
            <TimeBox id="teacher-timing-end" label="Leaves at" value={form.end} onChange={(end) => edit({ end })} />
          </Field>
        </div>
        {problem && (
          <p id="teacher-timing-problem" tabIndex={-1} role="alert" className="text-sm font-medium text-danger outline-none">
            {problem}
          </p>
        )}
        <fieldset className="flex flex-wrap gap-x-4 gap-y-2">
          <legend className="mb-1.5 text-xs font-bold text-foreground">Days</legend>
          {schoolDays.map((day) => (
            <label key={day} className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                className="size-4 accent-[var(--color-primary)]"
                checked={form.days.includes(day)}
                onChange={() => edit({ days: form.days.includes(day) ? form.days.filter((d) => d !== day) : [...form.days, day].sort((a, b) => a - b) })}
              />
              {DAY_NAMES[day]}
            </label>
          ))}
        </fieldset>
        {outside.length > 0 && (
          <div id="teacher-timing-lessons" tabIndex={-1} role="alert" className="space-y-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2.5 text-sm text-danger outline-none">
            {outside.map((m) => (
              <p key={m} className="font-medium">
                {m}
              </p>
            ))}
            <label className="flex cursor-pointer items-center gap-2 font-semibold">
              <input type="checkbox" className="size-4 accent-[var(--color-danger)]" checked={anyway} onChange={(e) => setAnyway(e.target.checked)} />
              Change it anyway
            </label>
          </div>
        )}
        {warnings.length > 0 && (
          <div role="status" className="space-y-1 rounded-lg border border-warning-line bg-warning-soft px-3 py-2 text-sm font-semibold text-warning">
            {warnings.map((w) => (
              <p key={w}>{w}</p>
            ))}
          </div>
        )}
        <ModalError message={error ? error.message : null} />
        {department.timing && (
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() =>
              sure.ask({ say: `The own timing of the ${department.name} teachers will be removed. They follow the school's time.`, yes: "Yes, same as school" }, () =>
                run(async () => {
                  await remove(department.departmentId).unwrap();
                  push("success", `${department.name} teachers follow the school's time`);
                })
              )
            }
          >
            Same as school
          </Button>
        )}
      </div>
      {sure.dialog}
    </AppModal>
  );
}
