import { Fragment, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ArrowLeft, BookOpen, Check, Plus, Search, Trash2, UserCog, UserRound } from "lucide-react";
import { cn } from "../../utils/helpers";
import { matchChoices, type Spread, type SubjectChoice, type TeacherChoice } from "../../utils/timetable";
import { AppModal } from "../ui/AppModal";
import { Input } from "../ui/Input";

/** One row of the list: a subject of the choices, or, last, the offer to make what was typed a new subject. */
type Row = { kind: "choice"; choice: SubjectChoice } | { kind: "create"; name: string };

/** What a row says under the subject's name: its usual teacher (and what is wrong with them then), or where the subject comes from. */
function detail(choice: SubjectChoice, teacher: string | null, trouble: string | null): { text: string; bad: boolean } {
  if (trouble) return { text: trouble, bad: true };
  if (choice.kind === "class") return { text: teacher ?? "No teacher yet", bad: false };
  if (choice.kind === "school") return { text: "In your school, not in this class yet", bad: false };
  return { text: "Usual subject, added to your school", bad: false };
}

/** What a teacher teaches, on the right of their row: the subject of this period in the strong colour (when they teach it), then their others. */
function TeacherSubjects({ ids, names, putting }: { ids: readonly string[]; names: (id: string) => string | null; putting: string | null }) {
  const ordered = [...ids.filter((id) => id === putting), ...ids.filter((id) => id !== putting)];
  const shown = ordered.map((id) => ({ id, name: names(id) })).filter((x): x is { id: string; name: string } => !!x.name);
  if (shown.length === 0) return null;
  return (
    <span className="ml-2 max-w-[48%] shrink-0 truncate text-right text-xs" aria-hidden>
      {shown.map((x, i) => (
        <span key={x.id} className={x.id === putting ? "font-bold text-primary-deep" : "font-medium text-foreground-muted"}>
          {i > 0 && ", "}
          {x.name}
        </span>
      ))}
    </span>
  );
}

/**
 * The window that opens on a period of the week (2026-12-24, owner: "popup ki jagah modal, proper dikhe kaun sa subject, kaun sa teacher"; it was a box
 * beside the period), in **two steps** (2026-11-13: it was a short list of subjects with the teachers squeezed under it):
 *  1. **The subject**: type the first letters of a subject, see what fits (the class's own subjects first, how many periods each has in
 *     already, and a teacher who cannot take this period in red), and pick it with a click or Enter. Something typed that is in no list can be
 *     added as a new subject. The one the period has now is ticked.
 *  2. **The teacher**: once the period has a subject (a click on it, or a period that already has one) the box shows that subject on top (with
 *     **Change** to go back to the list) and the teachers under it: the usual one (or No teacher), the mother teacher, and **the teachers who
 *     teach this subject**; the others are one click away (**Show all teachers**). A click on a teacher picks them. Under that are the ways to set
 *     the period's room or to take it out (it says so when the school has no teacher at all).
 * A period with several subjects (a choice) sets a teacher for each in the window instead. It only says what was picked: the page puts it in the week.
 */
export function PeriodPicker({
  title,
  times,
  choices,
  current,
  teacherName,
  trouble,
  onChoose,
  onCreate,
  spread,
  teachers,
  onTeacher,
  clash = null,
  onEditLesson,
  onTakeOut,
  onClose,
  dotOf,
  top,
  bottom,
  actions,
  emptyText,
}: {
  /** The teacher's timetable (2026-12-26): what the window asks first (the class), above the choice of how far; what the pick will do, under the
   * list; and its Save, in the footer. The class's own window has none of these. */
  top?: ReactNode;
  bottom?: ReactNode;
  actions?: ReactNode;
  /** Said in the list when it has no subject to offer (the class is not chosen yet). */
  emptyText?: string;
  /** A subject's colour (its dot in the list, as in the week), when it has one. */
  dotOf?: (subjectId: string) => string | undefined;
  /** For example "Monday, Period 1". */
  title: string;
  /** For example "08:30 to 09:10". */
  times: string;
  choices: readonly SubjectChoice[];
  /** The subjects the period has now. */
  current: readonly string[];
  teacherName: (teacherId: string | null) => string | null;
  /** What is wrong with the subject's usual teacher at this period, or null. */
  trouble: (choice: SubjectChoice) => string | null;
  /** The page puts the subject in and closes the box (it may first have to add the subject to the school). */
  onChoose: (choice: SubjectChoice) => void | Promise<void>;
  onCreate: (name: string) => void | Promise<void>;
  /** A Pre-Primary class: put the subject in this period all week (the usual way), in half of this day (before or after the lunch) or in the whole day. */
  spread?: { value: Spread; onChange: (next: Spread) => void };
  /** Only for a period with one lesson: its teachers (none: the school has no teacher), and what was picked. */
  teachers?: { subjectId?: string; subjectName: string; choices: readonly TeacherChoice[] };
  onTeacher?: (teacherId: string | null) => void;
  /**
   * The period's teacher has another class at this time (2026-12-25, the owner: "yahan Dinesh ko rakhna zaroori hai, doosri jagah se hat jaye"):
   * what the clash is, and the way to keep them here by taking that other lesson out. Answers why it failed, or null.
   */
  clash?: { message: string; teacherName: string; onKeep: () => Promise<string | null> } | null;
  /** Only for a period that has a lesson. */
  onEditLesson?: () => void;
  onTakeOut?: () => void;
  onClose: () => void;
}) {
  const uid = useId();
  const list = useRef<HTMLUListElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  // A subject that has to be added to the school first takes a moment: the box waits for it.
  const [busy, setBusy] = useState(false);
  // Step 2 is the teacher; "Change" goes back to the subjects. "Show all teachers" adds the ones who do not teach the subject.
  const [changing, setChanging] = useState(false);
  // On a phone the cursor is not put in the search box (the list is shown first; the keyboard comes when the box is touched). Asked once, when the box opens.
  const [small] = useState(() => window.matchMedia?.("(max-width: 639px)").matches ?? false);

  const typed = text.trim().replace(/\s+/g, " ");
  const rows = useMemo<Row[]>(() => {
    const found = matchChoices(choices, typed);
    const exact = choices.some((c) => c.label.toLowerCase() === typed.toLowerCase());
    return [...found.map((choice): Row => ({ kind: "choice", choice })), ...(typed && !exact ? [{ kind: "create", name: typed } as Row] : [])];
  }, [choices, typed]);
  const at = Math.min(active, Math.max(rows.length - 1, 0));

  // The row the keys are on stays in sight. Only the list is scrolled, by hand: scrollIntoView could scroll the page too, and a box
  // beside a period closes when the page moves under it.
  useEffect(() => {
    const box = list.current;
    const row = box?.querySelector<HTMLElement>(`[data-row="${at}"]`);
    if (!box || !row) return;
    if (row.offsetTop < box.scrollTop) box.scrollTop = Math.max(row.offsetTop - 6, 0);
    else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight + 6;
  }, [at]);

  async function choose(row: Row | undefined) {
    if (!row || busy) return;
    setBusy(true);
    try {
      await (row.kind === "choice" ? onChoose(row.choice) : onCreate(row.name));
      // The subject is in the period: the box goes on to its teacher.
      setChanging(false);
      setText("");
    } finally {
      setBusy(false);
    }
  }

  function keys(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive(Math.min(at + 1, rows.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive(Math.max(at - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      void choose(rows[at]);
    }
  }

  const filled = current.length > 0;
  const step: "subject" | "teacher" = teachers && !changing ? "teacher" : "subject";
  // The teacher step has its own search box (2026-12-24, owner: the same as the subjects'): what is typed keeps the teachers whose name has it.
  const [teacherText, setTeacherText] = useState("");
  // Where there is no search box to take the focus (no teacher at all, or a phone, which does not open the keyboard by itself), it goes to the window,
  // so the keys (Tab, Escape) stay with it: the subject that was clicked is gone from the page when the teacher step comes.
  const wasStep = useRef(step);
  const noSearch = small || (teachers?.choices.length ?? 0) === 0;
  useEffect(() => {
    if (wasStep.current !== step && step === "teacher" && noSearch) root.current?.focus();
    wasStep.current = step;
  }, [step, noSearch]);
  // The teachers shown: those who teach the subject (and the usual teacher, the mother teacher, the one the period has); the rest on request.
  const allChoices = teachers?.choices ?? [];
  const wanted = teacherText.trim().toLowerCase();
  const shownChoices = wanted ? allChoices.filter((c) => c.label.toLowerCase().includes(wanted)) : allChoices;
  const nobodyTeaches = allChoices.some((c) => c.value !== null) && !allChoices.some((c) => c.value !== null && c.teaches);

  // The subjects a teacher teaches, said on the right of their name: the one being put in first (2026-12-24, owner).
  const subjectNameOf = (id: string) => choices.find((x) => x.value === id)?.label ?? null;
  const putting = teachers?.subjectId ?? null;

  // Who the period has now, for the line that says it plainly (the radio under it is the way to change them).
  const teacherNow = allChoices.find((c) => c.selected)?.label ?? "No teacher yet";

  // A teacher who does not teach this subject may be put in, after one question (2026-12-25, the owner: "wo science ka teacher hai, aap hindi me
  // daal rahe ho, are you sure", so whoever makes the timetable sees it): the list stays as it is and is only told what they teach.
  const [unsure, setUnsure] = useState<TeacherChoice | null>(null);
  const [keeping, setKeeping] = useState(false);
  const [keepError, setKeepError] = useState<string | null>(null);
  const keepHere = async () => {
    if (!clash) return;
    setKeeping(true);
    setKeepError(null);
    const failed = await clash.onKeep();
    setKeeping(false);
    if (failed) setKeepError(failed);
  };
  const pickTeacher = (c: TeacherChoice) => {
    if (c.value !== null && !c.teaches && !c.selected) return setUnsure(c);
    onTeacher?.(c.value);
  };
  const theirSubjects = (c: TeacherChoice) => {
    const names = c.subjectIds.map(subjectNameOf).filter((n): n is string => !!n);
    return names.length === 0 ? null : names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  };
  // Where the teachers who do not teach the subject begin, for the "Other teachers" line over them.
  const firstOther = shownChoices.findIndex((c) => c.value !== null && !c.teaches);
  const hasTeaching = shownChoices.slice(0, Math.max(0, firstOther)).some((c) => c.value !== null);

  return (
    <AppModal
      title={title}
      label={`${title}: choose the subject`}
      icon={BookOpen}
      size="lg"
      dialogClassName="sm:max-w-[44rem]!"
      inlineHeader
      busy={busy}
      onClose={onClose}
      footer={
        <div className="flex min-h-10 w-full flex-wrap items-center justify-end gap-2">
          {actions}
          {/* No Room button for now (2026-12-24, owner: "room number abhi nahi dena"); a period with several subjects keeps Teacher & room, its only way to its teachers. */}
          {filled && ((onEditLesson && !teachers) || onTakeOut) && (
            <>
              {onEditLesson && !teachers && (
              <button type="button" onClick={onEditLesson} className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20">
                <UserCog className="size-4" aria-hidden />
                Teacher & room
              </button>
            )}
            {onTakeOut && (
              <button type="button" onClick={onTakeOut} className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-danger/40 bg-surface px-4 text-sm font-semibold text-danger transition-colors hover:bg-danger-soft focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-danger/20">
                <Trash2 className="size-4" aria-hidden />
                Take it out
              </button>
            )}
            </>
          )}
        </div>
      }
    >
      <div ref={root} tabIndex={-1} className="space-y-4 outline-none">
        <p className="-mt-1 text-sm font-semibold text-foreground-muted">{times}</p>
        {top}

        {/* The clash of this period, and the way out besides another teacher: keep this one, take them out of the other class (2026-12-25). */}
        {clash && (
          <div role="alert" className="space-y-2 rounded-xl border border-danger/30 bg-danger-soft/50 px-3 py-2.5 text-sm">
            <p className="text-danger">{clash.message}</p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={keeping}
                onClick={() => void keepHere()}
                className="inline-flex h-9 cursor-pointer items-center justify-center rounded-lg bg-danger px-3 text-sm font-semibold text-white transition-colors hover:bg-danger/90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-danger/25 disabled:cursor-wait disabled:opacity-70"
              >
                {keeping ? "Taking out…" : `Keep ${clash.teacherName} here, take that period out`}
              </button>
              <span className="text-xs text-foreground-muted">That period of the other class is left empty. Or choose another teacher below.</span>
            </div>
            {keepError && <p className="text-xs font-medium text-danger">{keepError}</p>}
          </div>
        )}

        {spread && (
          <div role="radiogroup" aria-label="Put the subject in" className="grid grid-cols-3 gap-0.5 rounded-lg bg-surface-muted p-0.5">
            {(["period", "half", "week"] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={spread.value === v}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => spread.onChange(v)}
                className={cn(
                  "h-8 cursor-pointer truncate rounded-md px-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30",
                  spread.value === v ? "bg-surface text-primary-deep shadow-sm" : "text-foreground-muted hover:text-foreground"
                )}
              >
                {v === "period" ? "This period" : v === "half" ? "Half week" : "Whole week"}
              </button>
            ))}
          </div>
        )}

        {step === "teacher" && teachers ? (
          // Step 2: what the period has, said plainly (the subject, with the way back to the list, and who takes it), then the teachers.
          <div className="grid h-16 gap-3 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-foreground-muted">Subject</p>
              <div className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary-soft/60 px-3 py-2">
                <span className="flex min-w-0 items-center gap-2 text-sm font-bold text-primary-deep">
                  <Check className="size-4 shrink-0" aria-hidden />
                  <span className="truncate">{teachers.subjectName}</span>
                </span>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setChanging(true)}
                  className="shrink-0 cursor-pointer rounded-md px-1.5 py-0.5 text-xs font-semibold text-primary-deep transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                >
                  Change
                </button>
              </div>
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-foreground-muted">Teacher now</p>
              <div className="mt-1 flex items-center gap-2 rounded-lg border border-border bg-surface-muted/60 px-3 py-2 text-sm font-bold text-foreground">
                <UserRound className="size-4 shrink-0 text-foreground-muted" aria-hidden />
                <span className="truncate">{teacherNow}</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex h-16 flex-col justify-end">
            {teachers && changing && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setChanging(false);
                  setText("");
                }}
                className="mb-1 inline-flex w-fit cursor-pointer items-center gap-1 text-[11px] font-semibold text-primary-deep hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
              >
                <ArrowLeft className="size-3.5" aria-hidden />
                Keep {teachers.subjectName}
              </button>
            )}
            <Input
              autoFocus={!small}
              icon={Search}
              role="combobox"
              aria-label="Subject for this period"
              aria-expanded
              aria-controls={`${uid}-list`}
              aria-autocomplete="list"
              aria-activedescendant={rows.length > 0 ? `${uid}-row-${at}` : undefined}
              autoComplete="off"
              placeholder={filled ? "Type to change the subject" : "Type a subject"}
              value={text}
              readOnly={busy}
              onChange={(e) => {
                setText(e.target.value);
                setActive(0);
              }}
              onKeyDown={keys}
              className="h-10"
            />
          </div>
        )}

        {step === "subject" && (
          <div className="flex flex-col">
          <p className="shrink-0 pb-1 text-[11px] font-bold uppercase tracking-wide text-foreground-muted">Subjects</p>
          <ul id={`${uid}-list`} ref={list} role="listbox" aria-label="Subjects" aria-busy={busy} className={cn("relative h-64 overflow-y-auto rounded-xl border border-border p-1.5", busy && "pointer-events-none opacity-60")}>
            {rows.length === 0 && emptyText && <li className="px-2.5 py-2 text-sm font-medium text-foreground-muted">{emptyText}</li>}
            {rows.map((row, i) => {
              const isActive = i === at;
              const common = {
                id: `${uid}-row-${i}`,
                role: "option" as const,
                "aria-selected": isActive,
                "data-row": i,
                // The mouse must not take the focus from the box: typing goes on after a hover or a click.
                onMouseDown: (e: React.MouseEvent) => e.preventDefault(),
                onMouseMove: () => setActive(i),
                onClick: () => void choose(row),
              };
              if (row.kind === "create") {
                return (
                  <li key="create" {...common} aria-label={`Add “${row.name}” as a new subject`} className={cn("flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm font-semibold text-primary-deep", isActive && "bg-primary-soft")}>
                    <Plus className="size-4 shrink-0" aria-hidden />
                    <span className="min-w-0 truncate">Add “{row.name}” as a new subject</span>
                  </li>
                );
              }
              const { choice } = row;
              const here = current.includes(choice.value);
              const info = detail(choice, teacherName(choice.teacherId), trouble(choice));
              return (
                <li key={choice.value} {...common} aria-label={choice.label} aria-describedby={`${uid}-d-${i}`} className={cn("flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2", here ? "bg-primary-soft/70 ring-1 ring-inset ring-primary/30" : isActive && "bg-surface-muted")}>
                  <span aria-hidden className={cn("size-2 shrink-0 rounded-full", dotOf?.(choice.value) ?? "bg-border")} />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-sm text-foreground", here ? "font-bold text-primary-deep" : "font-semibold")}>{choice.label}</span>
                    <span id={`${uid}-d-${i}`} className={cn("block truncate text-xs", info.bad ? "font-medium text-danger" : "text-foreground-muted")}>
                      {info.text}
                    </span>
                  </span>
                  {choice.kind === "class" && choice.periodsPerWeek > 0 && (
                    <span className={cn("shrink-0 rounded-md bg-surface-muted px-1.5 py-0.5 text-xs font-semibold tabular-nums", choice.placed >= choice.periodsPerWeek ? "text-success" : "text-foreground-muted")} title="Periods in the week now, of the periods a week it was given">
                      {choice.placed}/{choice.periodsPerWeek}
                    </span>
                  )}
                  {here && <Check className="size-4 shrink-0 text-primary" aria-label="In this period now" />}
                </li>
              );
            })}
          </ul>
          </div>
        )}
        {bottom}

        {step === "teacher" && teachers && (
          <div className="flex flex-col">
            <p className="shrink-0 pb-1 text-[11px] font-bold uppercase tracking-wide text-foreground-muted">Teacher</p>
            {allChoices.length === 0 ? (
              <p className="px-2.5 py-1.5 text-sm font-medium text-foreground-muted">No teacher available in your school</p>
            ) : (
              <>
                {/* The search box and the list are as high together as the subjects' list alone (h-64), so the window keeps its height from step to step. */}
                <Input
                  autoFocus={!small}
                  icon={Search}
                  aria-label="Search a teacher"
                  autoComplete="off"
                  placeholder="Type to find a teacher"
                  value={teacherText}
                  onChange={(e) => setTeacherText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    const first = shownChoices.find((c) => !c.disabled);
                    if (first) pickTeacher(first);
                  }}
                  className="mb-2 h-10"
                />
                {unsure ? (
                  <div role="alertdialog" aria-label={`Put ${unsure.label} on ${teachers.subjectName}?`} className="flex h-52 flex-col justify-center gap-3 rounded-xl border border-warning-line bg-warning-soft/50 p-4">
                    <p className="text-sm text-foreground">
                      <strong>{unsure.label}</strong> {theirSubjects(unsure) ? <>teaches {theirSubjects(unsure)}</> : <>has no subject set</>}, not {teachers.subjectName}. Put {unsure.label} on{" "}
                      {teachers.subjectName}?
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" autoFocus onClick={() => onTeacher?.(unsure.value)} className="inline-flex h-10 cursor-pointer items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-white transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20">
                        Yes, put {unsure.label}
                      </button>
                      <button type="button" onClick={() => setUnsure(null)} className="inline-flex h-10 cursor-pointer items-center justify-center rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20">
                        Back
                      </button>
                    </div>
                  </div>
                ) : (
                <div role="radiogroup" aria-label={`Teacher for ${teachers.subjectName}`} className="h-52 overflow-y-auto rounded-xl border border-border p-1.5">
                  {nobodyTeaches && !wanted && <p className="px-2.5 pb-1 pt-0.5 text-xs text-foreground-muted">No teacher is set to teach {teachers.subjectName} yet.</p>}
                  {wanted && shownChoices.length === 0 && <p className="px-2.5 py-2 text-sm font-medium text-foreground-muted">No teacher has this name</p>}
                  {shownChoices.map((c, i) => (
                    <Fragment key={c.value ?? "usual"}>
                    {i === firstOther && hasTeaching && <p className="px-2.5 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wide text-foreground-muted">Other teachers</p>}
                    <button
                      type="button"
                      role="radio"
                      aria-checked={c.selected}
                      aria-label={c.label}
                      disabled={c.disabled}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => pickTeacher(c)}
                      className={cn(
                        "flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent",
                        c.selected ? "bg-primary-soft/70" : "hover:bg-surface-muted"
                      )}
                    >
                      <span aria-hidden className={cn("flex size-4 shrink-0 items-center justify-center rounded-full border", c.selected ? "border-primary bg-primary text-primary-foreground" : "border-foreground-muted/40 bg-surface")}>
                        {c.selected && <Check className="size-3" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={cn("block truncate text-sm text-foreground", c.selected ? "font-bold text-primary-deep" : "font-semibold")}>{c.label}</span>
                        {c.note && <span className={cn("block truncate text-xs", c.bad ? "font-medium text-danger" : "text-foreground-muted")}>{c.note}</span>}
                      </span>
                      <TeacherSubjects ids={c.subjectIds} names={subjectNameOf} putting={putting} />
                    </button>
                    </Fragment>
                  ))}
                </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </AppModal>
  );
}
