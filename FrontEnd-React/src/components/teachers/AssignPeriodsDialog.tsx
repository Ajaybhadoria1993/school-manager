import { useEffect, useMemo, useRef, useState } from "react";
import { shallowEqual, useSelector } from "react-redux";
import { skipToken } from "@reduxjs/toolkit/query";
import { CircleAlert, Plus, School, Trash2 } from "lucide-react";
import { DAY_NAMES, DAY_SHORT } from "../../constants/timetable";
import { timetableApi, useCreateSubjectMutation, useGetGridQuery, useGetOverviewQuery, useGetSubjectsQuery, useGetTeacherClassesQuery, usePlaceTeacherPeriodsMutation } from "../../redux/api/timetableApi";
import { useOneDays } from "../../hooks/useOneDays";
import type { RootState } from "../../redux/store";
import type { AssignStart, GridView, Teacher, TeacherPeriodsEntry } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";
import { ALL_WEEKS, answeredEntry, byKey, daysText, entryOf, alwaysNoteOf, everyWeek, gridRefOf, rowOverlaps, rowProblems, unitOf, unitValue, weeksText, whenText, withHandoff, type Handoff, type PeriodRow, type RowFacts } from "../../utils/teacherPeriods";
import { periodDates } from "../../utils/teacherChange";
import { todayInIndia } from "../../utils/students";
import { TeacherChangeDialog, type TeacherScope } from "../timetable/TeacherChangeDialog";
import { AppModal, CancelButton, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { SearchSelect } from "../ui/SearchSelect";
import { Select } from "../ui/Select";
import { useToast } from "../ui/toast-context";

let made = 0;
const newRow = (start?: Partial<PeriodRow>): PeriodRow => ({ key: `row-${(made += 1)}`, unit: "", subjectId: "", period: 0, days: [], weeks: [...ALL_WEEKS], replace: false, take: false, ...start });
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * **Assign class** on a teacher's page (2026-12-26, a school's request: "teacher par jaayein, line se batayein kis class mein kaunsa period kis
 * subject ka, Save karein to timetable par aa jaaye"): the teacher's name on top, then a row for each class: the class, the subject (the ones they
 * teach first), the period (its time is said at once) and the days. Each row says what is in the way before Save: a period that is another
 * subject's (a tick gives it to this one, the other subject loses it), a subject that is another teacher's (a tick gives it to this one, with its
 * periods in that class), the teacher busy in another class, a day they do not come, two rows at the same time. The total of their periods a
 * week is shown as it will be. Save is never switched off: it brings the first row that cannot be kept into view. It goes into Week 1 (and the
 * weeks that follow it).
 */
export function AssignPeriodsDialog({ teacher, start, onClose }: { teacher: Teacher; start?: AssignStart; onClose: () => void }) {
  const [rows, setRows] = useState<PeriodRow[]>(() => [
    newRow({
      ...(start?.classId ? { unit: unitValue(start.classId, start.sectionId ?? null) } : {}),
      ...(start?.subjectId ? { subjectId: start.subjectId } : {}),
      // A box of the teacher's timetable: its period and day stay when the class is chosen.
      ...(start?.period ? { period: start.period, days: start.days ?? [], pinned: true } : {}),
    }),
  ]);
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<{ message: string; byRow: Map<number, string[]> } | null>(null);
  const [shake, setShake] = useState(0);
  const [place, { isLoading }] = usePlaceTeacherPeriodsMutation();
  const { push } = useToast();
  const overview = useGetOverviewQuery({ status: "all" });
  const units = useMemo(() => (overview.data?.data.units ?? []).filter((u) => u.hasTiming), [overview.data]);
  const unitOptions = units.map((u) => ({ value: unitValue(u.classId, u.sectionId), label: u.label }));
  const labelOf = (value: string) => units.find((u) => unitValue(u.classId, u.sectionId) === value)?.label ?? "the class";
  const classes = useGetTeacherClassesQuery(teacher.id).data?.data;
  const now = (classes?.subjects ?? []).reduce((sum, s) => sum + s.placedPeriods, 0);

  // Each row's class timetable of Week 1 to 4 (the row's own reads, from the cache), flat so the list is compared item by item.
  const flat = useSelector((state: RootState) => rows.flatMap((r) => ALL_WEEKS.map((w) => (r.unit ? timetableApi.endpoints.getGrid.select(gridRefOf(r.unit, w))(state).data?.data : undefined))), shallowEqual);
  const grids = rows.map((r, i) => new Map(ALL_WEEKS.flatMap((w, j) => ((w === 1 || r.weeks.includes(w)) && flat[i * 4 + j] ? [[w, flat[i * 4 + j]!] as const] : []))));
  // A row whose period already has its subject with another teacher is for only these periods until How long is answered at Save.
  const settled = rows.map((r, i) => withHandoff(r, grids[i], teacher.id));
  const facts: (RowFacts | null)[] = settled.map((x) => x.facts);
  const overlaps = rowOverlaps(rows, grids, labelOf);
  const subjectOf = (i: number) => grids[i].get(1)?.allotments.find((a) => a.subjectId === rows[i].subjectId)?.subjectName;
  const problems = rows.map((_, i) => [...rowProblems(settled[i].row, facts[i], teacher.name, subjectOf(i)), ...(overlaps.has(i) ? [overlaps.get(i)!] : [])]);
  const adds = facts.reduce((sum, f, i) => sum + (f ? f.adds + (settled[i].row.take && !settled[i].row.keepMain && f.owner ? f.owner.periods : 0) : 0), 0);

  // The How long question (2026-12-26, the owner: "Assign class form mein bhi yahi sawaal laga do"), one row after another; what each answer sends
  // is made at Save, so the question does not need the class timetables any more.
  const { save: saveDays, takeBack, saving: savingDay } = useOneDays();
  const [asking, setAsking] = useState<{ queue: HowLong[]; at: number; answers: Map<number, { scope: TeacherScope; dates: string[] }> } | null>(null);
  const [askError, setAskError] = useState<string | null>(null);

  const change = (i: number, next: Partial<PeriodRow>) => {
    setFailure(null);
    setRows((list) => list.map((r, at) => (at === i ? { ...r, ...next } : r)));
  };

  async function save() {
    setTried(true);
    setFailure(null);
    const bad = problems.findIndex((p) => p.length > 0);
    if (bad >= 0) {
      setShake((n) => n + 1);
      document.getElementById(`assign-row-${rows[bad].key}`)?.scrollIntoView?.({ block: "center", behavior: "smooth" });
      return;
    }
    // A row whose weeks are still being read: Save waits for them.
    if (rows.some((_, i) => !facts[i])) return;
    const today = todayInIndia();
    const queue = rows.flatMap((r, i): HowLong[] => {
      const { handoff, asks, row, facts: f } = settled[i];
      if (!asks) return [];
      const g = grids[i].get(1)!;
      const main = g.allotments.find((a) => a.subjectId === r.subjectId)?.teacherId ?? null;
      // The days the period has the subject with another teacher: "only on dates" is about them; the other days are put in the week as they are.
      const handed = [...new Set(handoff.map((h) => h.day))].sort((a, b) => a - b);
      const rest = row.days.filter((d) => !handed.includes(d));
      const restEntry = rest.length > 0 ? entryOf({ ...row, days: rest }, f!) : null;
      return [
        {
          index: i,
          subjectName: subjectOf(i) ?? "This subject",
          classId: unitOf(r.unit).classId,
          isMain: main === teacher.id,
          mainName: main ? (g.teachers.find((t) => t.id === main)?.name ?? null) : null,
          classLabel: labelOf(r.unit),
          periodText: `${daysText(row.days)}, Period ${row.period}`,
          // Those days' dates to come, Week 1 to Week 4 (2027-01-01), in a published timetable.
          dates: g.status === "published" ? handed.flatMap((d) => periodDates(1, today, d, today)).sort() : [],
          given: (g.oneDay ?? []).filter((o) => o.period === row.period).map((o) => ({ date: o.date, teacherName: o.teacher.name, mine: o.teacher.id === teacher.id })),
          alwaysNote: alwaysNoteOf(row, grids[i], teacher.id, teacher.name, subjectOf(i) ?? "The subject"),
          always: answeredEntry(row, f!, "always"),
          rest: restEntry ? { ...restEntry, ...(restEntry.replace ? { replace: restEntry.replace.filter((x) => rest.includes(x.day)) } : {}) } : null,
        },
      ];
    });
    if (queue.length > 0) {
      setAskError(null);
      setAsking({ queue, at: 0, answers: new Map() });
      return;
    }
    await keep(rows.map((_, i) => entryOf(settled[i].row, facts[i]!)));
  }

  /** An answer to How long: the next row's question, or, after the last, everything is saved (the dates first, then the week). */
  async function answer(scope: TeacherScope, dates: string[]) {
    if (!asking) return;
    const q = asking.queue[asking.at];
    const answers = new Map(asking.answers).set(q.index, { scope, dates });
    if (asking.at + 1 < asking.queue.length) return setAsking({ ...asking, at: asking.at + 1, answers });
    setAskError(null);
    const byIndex = new Map(asking.queue.map((x) => [x.index, x]));
    let days = 0;
    for (const [i, said] of answers) {
      if (said.scope !== "day") continue;
      const r = settled[i].row;
      try {
        await saveDays({ ...unitOf(r.unit), dates: said.dates, period: r.period, subjectId: r.subjectId, teacherId: teacher.id });
        days += said.dates.length;
      } catch (err) {
        // All or nothing: the dates of the rows before this one are taken back.
        await takeBack();
        setAskError(`${byIndex.get(i)!.classLabel}: ${getApiError(err)?.message ?? "Could not save. Try again."} Nothing was saved.`);
        return;
      }
    }
    const entries = rows.flatMap((_, i) => {
      const asked = byIndex.get(i);
      if (!asked) return [entryOf(settled[i].row, facts[i]!)];
      if (answers.get(i)!.scope === "always") return [asked.always];
      return asked.rest ? [asked.rest] : [];
    });
    if (entries.length === 0) {
      push("success", `${teacher.name} teaches on ${plural(days, "date")} chosen`);
      return onClose();
    }
    if (!(await keep(entries))) await takeBack();
  }

  /** The week's rows saved; false when that failed (what is wrong is shown on the rows). */
  async function keep(entries: TeacherPeriodsEntry[]): Promise<boolean> {
    try {
      const res = await place({ id: teacher.id, entries }).unwrap();
      const total = res.data.saved.reduce((sum, s) => sum + s.periods, 0);
      push("success", `${plural(total, "period")} put in the timetable for ${teacher.name}`);
      onClose();
      return true;
    } catch (err) {
      const e = getApiError(err);
      const byRow = new Map<number, string[]>();
      for (const d of Array.isArray(e?.details) ? (e.details as { path?: string; message: string }[]) : []) {
        const at = /^entries\.(\d+)/.exec(d.path ?? "");
        if (!at) continue;
        const i = Number(at[1]);
        byRow.set(i, [...(byRow.get(i) ?? []), d.message]);
      }
      setAsking(null);
      setFailure({ message: e?.message ?? "Could not save. Try again.", byRow });
      setShake((n) => n + 1);
      return false;
    }
  }

  if (asking) {
    const q = asking.queue[asking.at];
    return (
      <TeacherChangeDialog
        key={q.index}
        teacherName={teacher.name}
        subjectName={q.subjectName}
        mainName={q.mainName}
        isMain={q.isMain}
        classId={q.classId}
        classLabel={q.classLabel}
        periodText={q.periodText}
        dates={q.dates}
        given={q.given}
        busy={isLoading || savingDay}
        error={askError}
        alwaysNote={q.alwaysNote}
        step={asking.queue.length > 1 ? `${asking.at + 1} of ${asking.queue.length}` : null}
        onChoose={(scope, _free, chosen) => void answer(scope, chosen)}
        onClose={() => setAsking(null)}
      />
    );
  }

  return (
    <AppModal
      title={teacher.name}
      icon={School}
      size="lg"
      wide
      busy={isLoading}
      onClose={onClose}
      footer={
        <>
          <CancelButton onClose={onClose} disabled={isLoading} />
          <Button onClick={save} loading={isLoading}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-primary/20 bg-primary-soft/60 px-4 py-2.5">
        <p className="text-sm font-bold text-foreground">Assign class</p>
        <p className="ml-auto text-sm text-foreground-muted" aria-label="Periods a week">
          <span className="font-bold text-foreground">{plural(now, "period")}</span> a week now
          {adds > 0 && (
            <>
              {" "}
              · <span className="font-bold text-primary-deep">+{adds}</span> ={" "}
              <span className="font-bold text-foreground">{plural(now + adds, "period")}</span>
            </>
          )}
        </p>
      </div>

      <ol aria-label="Classes to assign" className="space-y-3">
        {rows.map((row, i) => (
          <RowCard
            key={row.key}
            index={i}
            row={row}
            grid={grids[i].get(1)}
            facts={facts[i]}
            handoff={settled[i].handoff}
            otherTaken={settled[i].otherTaken}
            teacher={teacher}
            unitOptions={unitOptions}
            problems={tried ? [...problems[i], ...(failure?.byRow.get(i) ?? [])] : (failure?.byRow.get(i) ?? [])}
            shake={shake}
            canRemove={rows.length > 1}
            onChange={(next) => change(i, next)}
            onRemove={() => setRows((list) => list.filter((_, at) => at !== i))}
          />
        ))}
      </ol>

      <Button variant="outline" size="sm" onClick={() => setRows((list) => [...list, newRow()])}>
        <Plus className="size-4" aria-hidden />
        Add another class
      </Button>

      {failure && failure.byRow.size === 0 && (
        <div key={shake} className="shake">
          <ModalError message={failure.message} />
        </div>
      )}
    </AppModal>
  );
}

function RowCard({
  index,
  row,
  grid,
  facts,
  handoff,
  otherTaken,
  teacher,
  unitOptions,
  problems,
  shake,
  canRemove,
  onChange,
  onRemove,
}: {
  index: number;
  row: PeriodRow;
  grid: GridView | undefined;
  facts: RowFacts | null;
  handoff: Handoff[];
  otherTaken: RowFacts["taken"];
  teacher: Teacher;
  unitOptions: { value: string; label: string }[];
  problems: string[];
  shake: number;
  canRemove: boolean;
  onChange: (next: Partial<PeriodRow>) => void;
  onRemove: () => void;
}) {
  // Week 1 is always read (the class's subjects and periods); the other weeks when the row is for them.
  const res = useGetGridQuery(row.unit ? gridRefOf(row.unit, 1) : skipToken);
  useGetGridQuery(row.unit && row.weeks.includes(2) ? gridRefOf(row.unit, 2) : skipToken);
  useGetGridQuery(row.unit && row.weeks.includes(3) ? gridRefOf(row.unit, 3) : skipToken);
  useGetGridQuery(row.unit && row.weeks.includes(4) ? gridRefOf(row.unit, 4) : skipToken);
  const all = everyWeek(row.weeks);
  // A class just chosen starts on all its school days.
  const fresh = useRef(row.days.length === 0);
  useEffect(() => {
    if (grid && fresh.current) {
      fresh.current = false;
      onChange({ days: grid.days.map((d) => d.day) });
    }
  }, [grid, onChange]);

  // The subject is searched by typing (2026-12-26, owner: "kuch type karun jaise hindi to hindi aa jaaye, agar nahi hai to add ho jaaye"): the
  // class's subjects, then the school's others (new to the class, it is added to it on Save), and a name the school does not have is made a
  // subject. The ones they teach come first ("jo wo padhata h wo top per rahe").
  const school = useGetSubjectsQuery("active").data?.data.items ?? [];
  const [makeSubject] = useCreateSubjectMutation();
  const [made, setMade] = useState<{ id: string; name: string }[]>([]);
  const [addError, setAddError] = useState<string | null>(null);
  const mine = new Set(teacher.subjectIds);
  const studied = grid?.allotments ?? [];
  const nameOf = (id: string | null) => (id ? (grid?.teachers.find((t) => t.id === id)?.name ?? "another teacher") : null);
  const inClass = new Set(studied.map((s) => s.subjectId));
  const choices = [
    ...studied.map((s) => ({
      value: s.subjectId,
      label: s.teacherId === teacher.id ? s.subjectName : s.teacherId ? `${s.subjectName} · ${nameOf(s.teacherId)}` : `${s.subjectName} · no teacher`,
      first: mine.has(s.subjectId) || s.teacherId === teacher.id,
      name: s.subjectName,
    })),
    ...[...school, ...made.filter((m) => !school.some((s) => s.id === m.id))]
      .filter((s) => !inClass.has(s.id))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((s) => ({ value: s.id, label: `${s.name} · new to this class`, first: mine.has(s.id), name: s.name })),
  ];
  // Stable: within each half the class's subjects stay before the school's others.
  const ordered = [...choices.filter((c) => c.first), ...choices.filter((c) => !c.first)];
  const subjectOptions = ordered.map(({ value, label }) => ({ value, label }));
  const subjectName = ordered.find((c) => c.value === row.subjectId)?.name ?? "This subject";
  const newToClass = !!row.subjectId && !inClass.has(row.subjectId);

  async function addSubject(text: string) {
    const wanted = text.trim().replace(/\s+/g, " ");
    if (wanted === "") return;
    const same = ordered.find((c) => c.name.toLowerCase() === wanted.toLowerCase());
    if (same) return onChange({ subjectId: same.value, take: false });
    if (wanted.length > 40) return setAddError("Keep the subject name under 40 characters");
    try {
      const created = await makeSubject({ name: wanted }).unwrap();
      setMade((now) => [...now, { id: created.data.id, name: created.data.name }]);
      setAddError(null);
      onChange({ subjectId: created.data.id, take: false });
    } catch (err) {
      setAddError(getApiError(err)?.message ?? "Could not add the subject. Try again.");
    }
  }
  const id = `assign-row-${row.key}`;

  return (
    <li id={id} aria-label={`Row ${index + 1}`} className={cn("space-y-3 rounded-xl border bg-surface p-3", problems.length > 0 ? "border-danger/40" : "border-border")}>
      <div className="flex items-center gap-2">
        <span className="flex size-6 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary-deep">{index + 1}</span>
        {/* A box of the teacher's timetable: its day and period are said until the class shows them. */}
        {row.pinned && !grid && (
          <span className="text-sm font-bold text-foreground">
            {row.days.map((d) => DAY_NAMES[d]).join(", ")} · Period {row.period}
          </span>
        )}
        {facts && facts.adds > 0 && (
          <span className="text-sm font-bold text-foreground">
            {plural(facts.adds, "period")}
            {!all && row.weeks.length > 0 && <span className="font-semibold text-foreground-muted"> · {weeksText(row.weeks)}</span>}
          </span>
        )}
        {canRemove && (
          <button
            type="button"
            aria-label={`Remove row ${index + 1}`}
            onClick={onRemove}
            className="ml-auto inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-semibold text-foreground-muted hover:bg-danger-soft hover:text-danger"
          >
            <Trash2 className="size-3.5" aria-hidden />
            Remove
          </button>
        )}
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        <Select
          aria-label={`Row ${index + 1}: class`}
          placeholder="Class"
          options={unitOptions}
          value={row.unit}
          onChange={(unit) => {
            fresh.current = !row.pinned;
            onChange({ unit, subjectId: "", replace: false, take: false, ...(row.pinned ? {} : { period: 0, days: [] }) });
          }}
        />
        <SearchSelect
          aria-label={`Row ${index + 1}: subject`}
          placeholder={row.unit && res.isFetching && !grid ? "Loading…" : "Type a subject"}
          options={subjectOptions}
          value={row.subjectId}
          disabled={!grid}
          create={{ idle: "", typed: (t) => `Add “${t}”`, onCreate: addSubject, inPlace: true }}
          onChange={(subjectId) => {
            setAddError(null);
            onChange({ subjectId, take: false });
          }}
        />
        <Select
          aria-label={`Row ${index + 1}: period`}
          placeholder="Period"
          options={facts?.periods ?? []}
          value={row.period ? String(row.period) : ""}
          disabled={!grid}
          onChange={(p) => onChange({ period: Number(p), replace: false })}
        />
      </div>

      {res.error && !grid && <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load this class's timetable."}</p>}
      {addError && <p className="text-sm font-medium text-danger">{addError}</p>}

      {grid && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={`Row ${index + 1}: days`}>
          {grid.days.map((d) => {
            const on = row.days.includes(d.day);
            return (
              <button
                key={d.day}
                type="button"
                aria-pressed={on}
                onClick={() => onChange({ days: on ? row.days.filter((x) => x !== d.day) : [...row.days, d.day].sort((a, b) => a - b) })}
                className={cn(
                  "h-8 min-w-12 cursor-pointer rounded-lg border px-2.5 text-xs font-bold transition-colors",
                  on ? "border-primary bg-primary text-white" : "border-border bg-surface text-foreground-muted hover:border-primary/40 hover:text-foreground"
                )}
              >
                {DAY_SHORT[d.day]}
              </button>
            );
          })}
          {facts?.time && <span className="ml-auto text-sm font-semibold tabular-nums text-foreground">{facts.time}</span>}
        </div>
      )}


      {handoff.length > 0 && (
        <p className="rounded-lg border border-primary/25 bg-primary-soft/50 px-3 py-2 text-sm text-foreground">
          Period {row.period} is {subjectName}: {byKey(handoff, (h) => h.teacherId ?? "").map(({ item, when }) => `${nameOf(item.teacherId) ?? "no teacher"} on ${whenText(when)}`).join(", ")}.
        </p>
      )}
      {facts && row.subjectId && otherTaken.length > 0 && (
        <Question
          tone="danger"
          text={`Period ${row.period} is ${byKey(otherTaken, (t) => `${t.subjectName}|${t.teacherName}`).map(({ item, when }) => `${item.subjectName}${item.teacherName ? ` (${item.teacherName})` : ""} on ${whenText(when)}`).join(", ")}.`}
          tick={`Take it off and give it to ${teacher.name}`}
          checked={row.replace}
          onCheck={(replace) => onChange({ replace })}
        />
      )}
      {facts && facts.becomes.length > 0 && (
        <p className="text-xs text-foreground-muted">
          Period {row.period} has {subjectName} with no teacher on {whenText(facts.becomes)}; it becomes {teacher.name}'s.
        </p>
      )}
      {/* An empty period of another teacher's subject (2026-12-26, the owner: "sirf yeh line"): saved without a question, said here. */}
      {facts?.owner && handoff.length === 0 && row.subjectId && row.period > 0 && facts.adds > 0 && (
        <p className="text-xs text-foreground-muted">
          {subjectName} stays {facts.owner.name}'s; {teacher.name} teaches {row.days.length === 1 ? "this period" : "these periods"}.
        </p>
      )}
      {facts && facts.already.length > 0 && facts.adds > 0 && <p className="text-xs text-foreground-muted">Already there on {whenText(facts.already)}.</p>}
      {newToClass && facts && facts.adds > 0 && (
        <p className="text-xs text-foreground-muted">
          {subjectName} is added to this class with {plural(facts.perWeekAfter, "period")} a week.
        </p>
      )}
      {facts && facts.perWeekAfter > facts.perWeek && facts.perWeek > 0 && (
        <p className="text-xs text-foreground-muted">
          The subject will have {facts.perWeekAfter} periods a week in this class (it had {facts.perWeek}).
        </p>
      )}

      {problems.length > 0 && (
        <ul key={shake} role="alert" className="shake space-y-1 rounded-lg bg-danger-soft px-3 py-2 text-sm font-medium text-danger">
          {problems.map((p) => (
            <li key={p} className="flex items-start gap-1.5">
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              {p}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** A row's How long question: what each answer sends. */
interface HowLong {
  index: number;
  classId: string;
  /** The teacher is the subject's main teacher already. */
  isMain: boolean;
  subjectName: string;
  mainName: string | null;
  classLabel: string;
  periodText: string;
  /** The dates "only on the dates I choose" offers (the days the period has the subject with another teacher). */
  dates: string[];
  /** Those of the class's period given to a teacher for that day already. */
  given: { date: string; teacherName: string; mine: boolean }[];
  /** Under From now on: the weeks of their own it fills too, and the periods it would bring at a time the teacher is busy. */
  alwaysNote: string | null;
  always: TeacherPeriodsEntry;
  /** With "only on dates": the row's other days, put in the week as they are (or none). */
  rest: TeacherPeriodsEntry | null;
}

/** A red (or amber) line saying what is in the way, with the one tick that settles it. */
function Question({ tone, text, tick, checked, onCheck }: { tone: "danger" | "warning"; text: string; tick: string; checked: boolean; onCheck: (on: boolean) => void }) {
  return (
    <div className={cn("space-y-1.5 rounded-lg border px-3 py-2", tone === "danger" ? "border-danger/30 bg-danger-soft/60" : "border-warning/40 bg-warning-soft")}>
      <p className={cn("text-sm font-medium", tone === "danger" ? "text-danger" : "text-warning")}>{text}</p>
      <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-foreground">
        <input type="checkbox" className="size-4 accent-primary" checked={checked} onChange={(e) => onCheck(e.target.checked)} />
        {tick}
      </label>
    </div>
  );
}
