import { useState } from "react";
import { CalendarDays, CalendarX2, School, UserMinus, UserRoundCheck } from "lucide-react";
import { Link } from "react-router";
import { useCan } from "../../hooks/useCan";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { TONES } from "../../constants/tones";
import { useAssignTeacherMutation, useGetTeacherClassesQuery, useGetTeacherWeekQuery, useRemoveOneDayMutation, useRemoveTeacherPeriodsMutation, useSetClassTeacherMutation } from "../../redux/api/timetableApi";
import type { AssignStart, Teacher, TeacherClasses, TeacherTeaching, TeacherUnit, TeacherWeek } from "../../types";
import { DAY_NAMES } from "../../constants/timetable";
import { dayAndMonth } from "../../utils/teacherChange";
import { MakeClassTeacherDialog } from "./MakeClassTeacherDialog";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";
import { classTones } from "../../utils/classTones";
import { ConfirmModal } from "../classes/ConfirmModal";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";
import { TeacherClassesTable } from "./TeacherClassesTable";
import { TeacherPeriodWindow } from "./TeacherPeriodWindow";
import { TeacherWeekGrid } from "./TeacherWeekGrid";

const periodsText = (n: number) => `${n} period${n === 1 ? "" : "s"} a week`;

/**
 * A teacher's Classes & subjects tab (2026-12-26, owner: "is teacher ka kaunsi class mein kaunsa subject kis time par dikhe, kind of timetable"):
 * on top their own **timetable** (a row for each period with its time, a column for each day, the class and subject in each box; `TeacherWeekGrid`)
 * with **Assign class**; under it one table of what they were given: class (with the class teacher post), subject, periods a week, how many are
 * in the timetable (with **Put in timetable** when some are not) and **Remove**, which asks first; the subject stays with the class, without a teacher.
 */
export function TeacherClassesBlock({ teacher, onAssign, index = 0, canChange = true }: { teacher: Teacher; onAssign: (start?: AssignStart) => void; index?: number; canChange?: boolean }) {
  const res = useGetTeacherClassesQuery(teacher.id);
  const [assign] = useAssignTeacherMutation();
  const [setClassTeacher] = useSetClassTeacherMutation();
  const { push } = useToast();
  const can = useCan();
  // A year that is over is only looked at: nothing is given or taken away.
  // A person who may see the teacher but not change them (Permissions) only reads what they have been given.
  const readOnly = useReadOnlyYear() || !canChange;
  const classes = res.data?.data;
  const t = TONES.info;
  const [asking, setAsking] = useState<
    | { kind: "subject"; row: TeacherTeaching }
    | { kind: "post"; unit: TeacherUnit }
    | { kind: "periods"; row: NonNullable<TeacherClasses["periodsOnly"]>[number] }
    | { kind: "lesson"; lesson: TeacherWeek["lessons"][number] }
    | { kind: "day"; day: NonNullable<TeacherWeek["oneDays"]>[number] }
    | null
  >(null);
  const [heading, setHeading] = useState(false);
  const [removePeriods] = useRemoveTeacherPeriodsMutation();
  const [removeOneDay] = useRemoveOneDayMutation();

  async function takeSubjectAway(s: TeacherTeaching) {
    await assign({ classId: s.classId, sectionId: s.sectionId, subjectId: s.subjectId, teacherId: null }).unwrap();
    push("success", `${s.subjectName} of ${s.label} has no teacher now`);
  }
  /** The periods taken out of the class's timetable (they are left empty); the subject stays with its teacher. */
  async function takePeriodsOut(input: { classId: string; sectionId: string | null; subjectId: string; slots?: { day: number; period: number }[] }, said: string) {
    await removePeriods({ id: teacher.id, ...input }).unwrap();
    push("success", said);
  }
  async function takePostAway(u: TeacherUnit) {
    await setClassTeacher({ classId: u.classId, sectionId: u.sectionId, teacherId: null }).unwrap();
    push("success", `${u.label} has no class teacher now`);
  }

  // Week 1 to 4 (2026-12-26, the owner: "grid ke upar Week 1-4 tabs"): the week today is in until a tab is chosen.
  const [picked, setPicked] = useState<number | null>(null);
  // A box of the timetable clicked (2026-12-26): the class timetable's period window, for this teacher.
  const [picking, setPicking] = useState<{ day: number; period: number; start: string; end: string } | null>(null);
  const weekRes = useGetTeacherWeekQuery(picked ? { id: teacher.id, week: picked } : teacher.id, { skip: !can("timetable.view", "timetable.edit") });
  const week = weekRes.data?.data;
  const mayEdit = can("timetable.edit");
  const posts = classes?.classTeacherOf ?? [];
  // To choose a class the school's classes are read, which takes the timetable permission; without it a post can still be taken away.
  const mayHead = teacher.isActive && !readOnly && (mayEdit || posts.length > 0);
  const postsText = posts.map((p) => p.label).join(", ");
  const placed = (classes?.subjects ?? []).reduce((n, s) => n + s.placedPeriods, 0);
  const unitTimetable = (classId: string, sectionId: string | null) => `/school/timetable?class=${classId}&section=${sectionId ?? "none"}&teacher=${teacher.id}`;

  return (
    <div className="space-y-5">
      <Card role="region" aria-label="Timetable" className="stagger-item relative overflow-hidden p-5" style={{ "--i": index } as React.CSSProperties}>
        <div aria-hidden className={cn("pointer-events-none absolute -right-12 -top-12 size-40 rounded-full bg-gradient-to-br to-transparent blur-2xl", t.glow)} />
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-section-heading flex items-center gap-2.5">
            <span aria-hidden className={cn("flex size-9 items-center justify-center rounded-xl", t.gradient)}>
              <CalendarDays className="size-4.5" />
            </span>
            Timetable
            {classes && <span className="text-sm font-semibold text-foreground-muted">{periodsText(week?.week ?? placed)}</span>}
          </h2>
          <div className="ml-auto flex flex-wrap items-center gap-3">
          {week && (
            <div role="tablist" aria-label="Week of the month" className="inline-flex rounded-lg border border-border bg-surface-muted p-0.5">
              {[1, 2, 3, 4].map((w) => {
                const on = (picked ?? week.shownWeek ?? 1) === w;
                return (
                  <button
                    key={w}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => setPicked(w)}
                    className={cn("relative h-8 cursor-pointer rounded-md px-3 text-sm font-semibold transition-colors", on ? "bg-surface text-primary-deep shadow-card" : "text-foreground-muted hover:text-foreground")}
                  >
                    Week {w}
                    {week.currentWeek === w && <span aria-label="this week" className="absolute right-1 top-1 size-1.5 rounded-full bg-success" />}
                  </button>
                );
              })}
            </div>
          )}
          {/* Whose class teacher they are, beside the weeks (2027-01-01, the owner): the button opens the window that changes it or takes it away. */}
          {!classes ? null : mayHead ? (
            <Button size="sm" variant="outline" onClick={() => setHeading(true)}>
              <UserRoundCheck className="size-4" aria-hidden />
              {posts.length > 0 ? `Class teacher: ${postsText}` : "Assign class teacher"}
            </Button>
          ) : (
            posts.length > 0 && <Badge tone="info">Class teacher: {postsText}</Badge>
          )}
          {teacher.isActive && !readOnly && mayEdit && (
            <Button size="sm" onClick={() => onAssign()}>
              <School className="size-4" aria-hidden />
              Assign class
            </Button>
          )}
          </div>
        </div>
        <div className="relative mt-4">
          {!can("timetable.view", "timetable.edit") ? null : weekRes.error && !week ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm text-danger">{getApiError(weekRes.error)?.message ?? "Could not load the timetable."}</p>
              <Button variant="outline" size="sm" onClick={() => weekRes.refetch()}>
                Try again
              </Button>
            </div>
          ) : !week ? (
            <Skeleton className="h-48 rounded-xl" />
          ) : (
            <TeacherWeekGrid
              week={week}
              timetableOf={mayEdit ? unitTimetable : undefined}
              onPick={teacher.isActive && !readOnly && mayEdit ? (day, period, start, end) => setPicking({ day, period, start, end }) : undefined}
              onOpen={teacher.isActive && !readOnly && mayEdit ? (box) => setAsking(box.kind === "lesson" ? { kind: "lesson", lesson: box.lesson } : { kind: "day", day: box.day }) : undefined}
            />
          )}
        </div>
      </Card>

      <Card role="region" aria-label="Classes" className="stagger-item p-5" style={{ "--i": index + 1 } as React.CSSProperties}>
        <h2 className="text-section-heading flex items-center gap-2.5">
          <span aria-hidden className={cn("flex size-9 items-center justify-center rounded-xl", t.gradient)}>
            <School className="size-4.5" />
          </span>
          Classes & subjects
        </h2>

        {res.error && !classes ? (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the classes."}</p>
            <Button variant="outline" size="sm" onClick={() => res.refetch()}>
              Try again
            </Button>
          </div>
        ) : !classes ? (
          <Skeleton className="mt-4 h-16 rounded-xl" />
        ) : classes.subjects.length + posts.length + (classes.periodsOnly ?? []).length === 0 ? (
          <p className="mt-4 text-sm text-foreground-muted">No class yet.</p>
        ) : (
          <TeacherClassesTable
            classes={classes}
            toneOf={week ? classTones(week, [...classes.subjects, ...(classes.periodsOnly ?? []), ...posts]) : undefined}
            timetableOf={mayEdit ? (u) => unitTimetable(u.classId, u.sectionId) : undefined}
            mayRemove={teacher.isActive && !readOnly}
            mayRemovePeriods={teacher.isActive && !readOnly && mayEdit}
            teacherName={teacher.name}
            onPut={teacher.isActive && !readOnly && mayEdit ? (s) => onAssign({ classId: s.classId, sectionId: s.sectionId, subjectId: s.subjectId }) : undefined}
            onRemoveSubject={(row) => setAsking({ kind: "subject", row })}
            onRemovePeriods={(row) => setAsking({ kind: "periods", row })}
          />
        )}
      </Card>

      {picking && <TeacherPeriodWindow teacher={teacher} {...picking} week={picked ?? week?.shownWeek ?? 1} onClose={() => setPicking(null)} />}
      {asking?.kind === "subject" && (
        <ConfirmModal
          title={`Take ${asking.row.subjectName} of ${asking.row.label} away from ${teacher.name}?`}
          confirmLabel="Take away"
          icon={UserMinus}
          onClose={() => setAsking(null)}
          onConfirm={() => takeSubjectAway(asking.row)}
        >
          <p>
            {asking.row.subjectName} stays with {asking.row.label}, but it will have <strong>no teacher</strong>.
            {asking.row.placedPeriods > 0 && ` Its ${asking.row.placedPeriods} period${asking.row.placedPeriods === 1 ? "" : "s"} already placed in the class's timetable stay there, with no teacher, until you give the subject to someone.`}
          </p>
          <p className="mt-2 text-foreground-muted">You can give it to {teacher.name} or to another teacher again at any time.</p>
        </ConfirmModal>
      )}
      {asking?.kind === "periods" && (
        <ConfirmModal
          title={`Take ${teacher.name}'s ${asking.row.subjectName} periods of ${asking.row.label} out?`}
          confirmLabel="Take out"
          icon={CalendarX2}
          onClose={() => setAsking(null)}
          onConfirm={() => takePeriodsOut({ classId: asking.row.classId, sectionId: asking.row.sectionId, subjectId: asking.row.subjectId }, `${asking.row.subjectName} periods of ${asking.row.label} taken out`)}
        >
          <p>
            Those periods of {asking.row.label} will be <strong>empty</strong>.{asking.row.mainTeacher && ` ${asking.row.subjectName} stays ${asking.row.mainTeacher}'s.`}
          </p>
        </ConfirmModal>
      )}
      {asking?.kind === "lesson" && (
        <ConfirmModal
          title={`${asking.lesson.label} · ${asking.lesson.subjectName}`}
          confirmLabel="Remove"
          icon={CalendarX2}
          onClose={() => setAsking(null)}
          onConfirm={() =>
            takePeriodsOut(
              { classId: asking.lesson.classId, sectionId: asking.lesson.sectionId, subjectId: asking.lesson.subjectId, slots: [{ day: asking.lesson.day, period: asking.lesson.period }] },
              `${DAY_NAMES[asking.lesson.day]}, Period ${asking.lesson.period} of ${asking.lesson.label} is empty now`
            )
          }
        >
          <p>
            {DAY_NAMES[asking.lesson.day]}, Period {asking.lesson.period} of {asking.lesson.label} will be <strong>empty</strong>, every week.
          </p>
          <p className="mt-2">
            <Link to={unitTimetable(asking.lesson.classId, asking.lesson.sectionId)} className="text-sm font-semibold text-primary-deep hover:underline">
              Open the timetable of {asking.lesson.label}
            </Link>
          </p>
        </ConfirmModal>
      )}
      {asking?.kind === "day" && (
        <ConfirmModal
          title={`Take back ${dayAndMonth(asking.day.date)}?`}
          confirmLabel="Take back"
          icon={CalendarX2}
          onClose={() => setAsking(null)}
          onConfirm={async () => {
            await removeOneDay(asking.day.id).unwrap();
            push("success", `${asking.day.label}'s Period ${asking.day.period} on ${dayAndMonth(asking.day.date)} goes back to ${asking.day.absentName}`);
          }}
        >
          <p>
            {asking.day.label}'s Period {asking.day.period} on {dayAndMonth(asking.day.date)} goes back to <strong>{asking.day.absentName}</strong>.
          </p>
        </ConfirmModal>
      )}
      {heading && (
        <MakeClassTeacherDialog
          teacher={teacher}
          posts={posts}
          mayChoose={mayEdit}
          onRemove={(unit) => {
            setHeading(false);
            setAsking({ kind: "post", unit });
          }}
          onClose={() => setHeading(false)}
        />
      )}
      {asking?.kind === "post" && (
        <ConfirmModal title={`Remove ${teacher.name} as class teacher of ${asking.unit.label}?`} confirmLabel="Remove" icon={UserMinus} onClose={() => setAsking(null)} onConfirm={() => takePostAway(asking.unit)}>
          <p>
            {asking.unit.label} will have <strong>no class teacher</strong> until you choose one. The subjects {teacher.name} teaches there are not changed.
          </p>
        </ConfirmModal>
      )}
    </div>
  );
}
