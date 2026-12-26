import { useState } from "react";
import { ArrowRight, CalendarDays, CalendarX2, School, Trash2, UserMinus, UserRoundCheck, X } from "lucide-react";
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
import { placementText } from "../../utils/timetablePlacement";
import { everyWeek, weeksText } from "../../utils/teacherPeriods";
import { ConfirmModal } from "../classes/ConfirmModal";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";
import { TeacherPeriodWindow } from "./TeacherPeriodWindow";
import { TeacherWeekGrid } from "./TeacherWeekGrid";

const removeButton =
  "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-semibold text-foreground-muted transition-colors hover:bg-danger-soft hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/30";

/** One class or section of the teacher: its subjects (the timetable's list) and whether they are its class teacher. */
interface UnitCard {
  key: string;
  unit: TeacherUnit;
  head: boolean;
  subjects: TeacherTeaching[];
}

/** The subjects and the class teacher posts of a teacher, class by class (in teaching order: the subjects' order first, then posts with no subject). */
function byClass(subjects: TeacherTeaching[], posts: TeacherUnit[]): UnitCard[] {
  const keyOf = (u: TeacherUnit) => `${u.academicYear.id}:${u.classId}:${u.sectionId ?? "-"}`;
  const cards = new Map<string, UnitCard>();
  for (const s of subjects) {
    const card = cards.get(keyOf(s)) ?? { key: keyOf(s), unit: s, head: false, subjects: [] };
    card.subjects.push(s);
    cards.set(card.key, card);
  }
  for (const p of posts) {
    const card = cards.get(keyOf(p)) ?? { key: keyOf(p), unit: p, head: false, subjects: [] };
    card.head = true;
    cards.set(card.key, card);
  }
  return [...cards.values()];
}

const periodsText = (n: number) => `${n} period${n === 1 ? "" : "s"} a week`;

/** Where the class's own timetable is, with this teacher offered first there. */
const timetableOf = (u: TeacherUnit, teacherId: string) => `/school/timetable?class=${u.classId}&section=${u.sectionId ?? "none"}&teacher=${teacherId}`;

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
  const cards = classes ? byClass(classes.subjects, classes.classTeacherOf) : [];
  const years = new Set(cards.map((c) => c.unit.academicYear.id)).size;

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
  const placed = cards.reduce((sum, c) => sum + c.subjects.reduce((n, s) => n + s.placedPeriods, 0), 0);
  const unitTimetable = (classId: string, sectionId: string | null) => `/school/timetable?class=${classId}&section=${sectionId ?? "none"}&teacher=${teacher.id}`;
  // Every subject in one list (the class teacher post that has no subject of its own has its row too).
  const rows = cards.flatMap((c): { card: UnitCard; s: TeacherTeaching | null; first: boolean; span: number }[] => (c.subjects.length > 0 ? c.subjects.map((s, i) => ({ card: c, s, first: i === 0, span: c.subjects.length })) : [{ card: c, s: null, first: true, span: 1 }]));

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
          {teacher.isActive && !readOnly && mayEdit && (
            <Button size="sm" variant="outline" className="ml-auto" onClick={() => setHeading(true)}>
              <UserRoundCheck className="size-4" aria-hidden />
              Make class teacher
            </Button>
          )}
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
        ) : cards.length === 0 && (classes.periodsOnly ?? []).length === 0 ? (
          <p className="mt-4 text-sm text-foreground-muted">No class yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-xl border border-border">
            <table aria-label="Classes of the teacher" className="w-full min-w-[40rem] border-collapse text-sm">
              <thead>
                <tr className="bg-surface-muted text-left text-xs font-bold uppercase tracking-wide text-foreground-muted">
                  <th scope="col" className="px-3.5 py-2.5">Class</th>
                  <th scope="col" className="px-3.5 py-2.5">Subject</th>
                  <th scope="col" className="px-3.5 py-2.5">A week</th>
                  <th scope="col" className="px-3.5 py-2.5">In timetable</th>
                  <th scope="col" className="w-px px-3.5 py-2.5"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ card: c, s, first, span }) => (
                  <tr key={`${c.key}:${s?.subjectId ?? "post"}`} className={cn("border-t border-border", first ? "" : "border-border/50")}>
                    {first && (
                      <th scope="row" rowSpan={span} aria-label={c.head ? `Class teacher of ${c.unit.label}` : c.unit.label} className="px-3.5 py-2.5 text-left align-middle">
                        <span className="flex flex-wrap items-center gap-1.5">
                          {mayEdit ? (
                            <Link to={timetableOf(c.unit, teacher.id)} title={`Open the timetable of ${c.unit.label}`} className="text-sm font-bold text-foreground hover:text-primary-deep hover:underline">
                              {c.unit.label}
                            </Link>
                          ) : (
                            <span className="text-sm font-bold text-foreground">{c.unit.label}</span>
                          )}
                          {years > 1 && <span className="text-xs font-medium text-foreground-muted">{c.unit.academicYear.name}</span>}
                          {c.head && (
                            <span className="inline-flex h-6 items-center gap-0.5 rounded-md bg-primary-soft pl-2 pr-0.5 text-xs font-semibold text-primary-deep ring-1 ring-inset ring-primary/20">
                              Class teacher
                              {!readOnly && (
                                <button
                                  type="button"
                                  aria-label={`${teacher.name} is no longer the class teacher of ${c.unit.label}`}
                                  title="Remove as class teacher"
                                  className="flex size-5 cursor-pointer items-center justify-center rounded text-primary-deep/70 transition-colors hover:bg-danger-soft hover:text-danger"
                                  onClick={() => setAsking({ kind: "post", unit: c.unit })}
                                >
                                  <X className="size-3" aria-hidden />
                                </button>
                              )}
                            </span>
                          )}
                        </span>
                      </th>
                    )}
                    {s ? (
                      <>
                        <td className="px-3.5 py-2.5 font-semibold text-foreground">{s.subjectName}</td>
                        <td className="px-3.5 py-2.5 tabular-nums text-foreground-muted">{s.periodsPerWeek}</td>
                        <td className="px-3.5 py-2.5">
                          <span className="flex flex-wrap items-center gap-2">
                            <Badge tone={s.placedPeriods >= s.periodsPerWeek ? "success" : "warning"}>{placementText(s.placedPeriods, s.periodsPerWeek)}</Badge>
                            {s.placedPeriods < s.periodsPerWeek && mayEdit && teacher.isActive && !readOnly && (
                              <button
                                type="button"
                                onClick={() => onAssign({ classId: s.classId, sectionId: s.sectionId, subjectId: s.subjectId })}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-primary-deep ring-1 ring-inset ring-primary/25 hover:bg-primary-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                              >
                                Put in timetable
                                <ArrowRight className="size-3.5" aria-hidden />
                              </button>
                            )}
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          {teacher.isActive && !readOnly && (
                            <button type="button" aria-label={`Take ${s.subjectName} of ${s.label} away from ${teacher.name}`} title="Remove" className={removeButton} onClick={() => setAsking({ kind: "subject", row: s })}>
                              <Trash2 className="size-4" aria-hidden />
                            </button>
                          )}
                        </td>
                      </>
                    ) : (
                      <td colSpan={4} className="px-3.5 py-2.5 text-foreground-muted">No subject of this class yet.</td>
                    )}
                  </tr>
                ))}
                {/* Periods in some weeks of another teacher's subject (2026-12-26): what they teach there, and whose subject it stays. */}
                {(classes.periodsOnly ?? []).map((p) => (
                  <tr key={`only:${p.academicYear.id}:${p.classId}:${p.sectionId ?? "-"}:${p.subjectId}`} className="border-t border-border">
                    <th scope="row" className="px-3.5 py-2.5 text-left align-middle text-sm font-bold text-foreground">
                      {mayEdit ? (
                        <Link to={timetableOf(p, teacher.id)} title={`Open the timetable of ${p.label}`} className="hover:text-primary-deep hover:underline">
                          {p.label}
                        </Link>
                      ) : (
                        p.label
                      )}
                    </th>
                    <td className="px-3.5 py-2.5 font-semibold text-foreground">{p.subjectName}</td>
                    <td className="px-3.5 py-2.5 tabular-nums text-foreground-muted">{p.periods}</td>
                    <td className="px-3.5 py-2.5">
                      <span className="flex flex-wrap items-center gap-2">
                        <Badge tone="info">{everyWeek(p.weeks) ? "Only these periods" : `${weeksText(p.weeks)} only`}</Badge>
                        {p.mainTeacher && <span className="text-xs text-foreground-muted">{p.mainTeacher}'s subject</span>}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 text-right">
                      {/* No reason to keep them (2026-12-26, the owner: "solid reason nahi hai to delete icon do"): the periods are taken out. */}
                      {teacher.isActive && !readOnly && mayEdit && (
                        <button type="button" aria-label={`Take ${teacher.name}'s ${p.subjectName} periods of ${p.label} out`} title="Remove" className={removeButton} onClick={() => setAsking({ kind: "periods", row: p })}>
                          <Trash2 className="size-4" aria-hidden />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
      {heading && <MakeClassTeacherDialog teacher={teacher} onClose={() => setHeading(false)} />}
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
