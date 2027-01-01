import { useId } from "react";
import { BookOpenText, Check, ChevronDown, Clock, NotebookPen, UserX, X, type LucideIcon } from "lucide-react";
import type { DayDiaryItem, DiaryPart } from "../../types";
import { clock12 } from "../../utils/clock";
import { diaryStamp, doneAfter, givenAt } from "../../utils/diaryEdits";
import { cn } from "../../utils/helpers";
import { halfState, joinedTimes, reportKey, writerOf, type HalfState } from "../../utils/teachingProgress";
import { DiaryFileList } from "../classwork/DiaryFiles";
import { Badge } from "../ui/Badge";

const HALVES: { part: DiaryPart; title: string; short: string; icon: LucideIcon }[] = [
  { part: "taught", title: "Class work", short: "CW", icon: NotebookPen },
  { part: "homework", title: "Homework", short: "HW", icon: BookOpenText },
];

const STATE: Record<HalfState, { word: string; icon: LucideIcon | null; tone: "success" | "warning" | "neutral" }> = {
  given: { word: "Given", icon: Check, tone: "success" },
  missing: { word: "Not given", icon: X, tone: "warning" },
  notyet: { word: "Not yet", icon: Clock, tone: "neutral" },
  away: { word: "Away", icon: UserX, tone: "neutral" },
  none: { word: "–", icon: null, tone: "neutral" },
};

/** The same columns for the heading and every row, so the words stand in a line; on a phone the two tags go under the class. */
const columns = "md:grid md:grid-cols-[8.5rem_minmax(0,1fr)_8.5rem_8.5rem_1.25rem] md:items-center md:gap-x-4";

/** The period's time; a subject written outside the timetable has none. */
function TimeCell({ item }: { item: DayDiaryItem }) {
  if (item.times.length === 0) return <>–</>;
  return (
    <>
      {joinedTimes(item.times).map((t) => (
        <span key={t.start} className="block whitespace-nowrap">{`${clock12(t.start)} – ${clock12(t.end)}`}</span>
      ))}
    </>
  );
}

/**
 * Whether the class work or the homework was given, in one tag, and under it the date and time it was (in amber when that was after the day
 * itself), with the name when the subject's other teacher gave it.
 */
function HalfTag({ item, date, part, short }: { item: DayDiaryItem; date: string; part: DiaryPart; short: string }) {
  const state = halfState(item, part);
  const { word, icon: Icon, tone } = STATE[state];
  const at = state === "given" && item.entry ? givenAt(item.entry, part) : null;
  const by = writerOf(item, part);
  // A name under one of the two makes it taller: both start at the top then, so the tags stay in a line.
  const named = HALVES.some((h) => writerOf(item, h.part));
  return (
    <span className={cn("flex max-w-[8.5rem] flex-col items-start gap-1 self-start", !named && "md:self-center")}>
      <span className="flex items-center gap-1.5">
        {/* On a wide screen the column's heading says it. */}
        <span className="text-xs font-bold text-foreground-muted md:sr-only">{short}</span>
        <Badge tone={tone} className="gap-1 whitespace-nowrap">
          {Icon && <Icon className="size-3.5" aria-hidden />}
          {word}
        </Badge>
      </span>
      {at && <span className={cn("whitespace-nowrap text-xs", doneAfter(at, date) ? "font-semibold text-warning" : "text-foreground-muted")}>{diaryStamp(at)}</span>}
      {by && <span className="text-xs font-semibold text-foreground-secondary [overflow-wrap:anywhere]">{`by ${by}`}</span>}
    </span>
  );
}

/** The class work or the homework of an opened subject, in full: the chapter, the words and the photos. */
function Half({ item, part, title, icon: Icon }: { item: DayDiaryItem; part: DiaryPart; title: string; icon: LucideIcon }) {
  const state = halfState(item, part);
  const entry = item.entry!;
  const at = part === "taught" ? item.chapters.findIndex((c) => c.id === entry.chapterId) : -1;
  return (
    <div role="group" aria-label={`${title} of ${item.classLabel} ${item.subjectName}`} className="min-w-0 space-y-2 rounded-xl border border-border bg-surface p-3.5">
      <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-foreground-muted">
        <Icon className="size-3.5" aria-hidden />
        {title}
      </p>
      {state === "given" ? (
        <>
          {at >= 0 && <p className="text-sm font-bold text-foreground">{`${at + 1}. ${item.chapters[at].name}`}</p>}
          {entry[part] && <p className="whitespace-pre-line text-sm leading-relaxed text-foreground [overflow-wrap:anywhere]">{entry[part]}</p>}
          <DiaryFileList files={entry.files} part={part} />
        </>
      ) : (
        <p className={cn("text-sm font-semibold", state === "missing" ? "text-warning" : "text-foreground-muted")}>{STATE[state].word}</p>
      )}
    </div>
  );
}

/** One subject of the day. Something given: a press opens it, whatever its length or photos. Nothing given: there is nothing to open. */
function Row({ item, date, open, onToggle }: { item: DayDiaryItem; date: string; open: boolean; onToggle: () => void }) {
  const panel = useId();
  const opens = HALVES.some(({ part }) => halfState(item, part) === "given");
  const line = cn("flex w-full flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-left", columns);
  const summary = (
    <>
      <span className="order-2 ml-auto text-right text-xs text-foreground-muted md:order-none md:ml-0 md:text-left">
        <TimeCell item={item} />
      </span>
      <span className="order-1 min-w-0 md:order-none">
        <span className="block font-bold text-foreground">{item.classLabel}</span>
        <span className="block text-sm text-foreground-secondary">{item.subjectName}</span>
      </span>
      {/* The two tags share a line of their own on a phone, with the arrow at its end. */}
      <span className="order-3 flex w-full items-center gap-4 md:contents">
        {HALVES.map(({ part, short }) => (
          <HalfTag key={part} item={item} date={date} part={part} short={short} />
        ))}
        {opens ? <ChevronDown aria-hidden className={cn("ml-auto size-5 shrink-0 text-foreground-muted transition-transform md:ml-0", open && "rotate-180")} /> : <span aria-hidden className="hidden md:block" />}
      </span>
    </>
  );
  if (!opens) {
    return (
      <li>
        <div className={line}>{summary}</div>
      </li>
    );
  }
  return (
    <li className={cn(open && "bg-surface-muted/60")}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panel}
        aria-label={`${item.classLabel} ${item.subjectName}`}
        onClick={onToggle}
        className={cn(line, "cursor-pointer hover:bg-surface-muted/60 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-primary/20")}
      >
        {summary}
      </button>
      {open && (
        <div id={panel} className="grid items-start gap-3 px-4 pb-4 md:grid-cols-2">
          {HALVES.map(({ part, title, icon }) => (
            <Half key={part} item={item} part={part} title={title} icon={icon} />
          ))}
        </div>
      )}
    </li>
  );
}

/**
 * One teacher's day for the school to look at: a line per subject that says apart whether the class work and the homework were given; a press
 * opens what was given (2026-12-30, the owner: long words or photos would spoil the page, so closed until pressed). Which are open is the
 * page's to keep (`opened`, by `reportKey`): its **Open all** opens every teacher's.
 */
export function TeacherDayRows({ label, items, date, opened, onToggle }: { label: string; items: DayDiaryItem[]; date: string; opened: ReadonlySet<string>; onToggle: (key: string) => void }) {
  return (
    <div>
      <div aria-hidden className={cn("hidden border-t border-border bg-surface-muted px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-foreground-muted", columns)}>
        <span>Time</span>
        <span>Class</span>
        {HALVES.map(({ part, title }) => (
          <span key={part}>{title}</span>
        ))}
        <span />
      </div>
      <ul aria-label={label} className="divide-y divide-border border-t border-border">
        {items.map((i) => (
          <Row key={reportKey(i)} item={i} date={date} open={opened.has(reportKey(i))} onToggle={() => onToggle(reportKey(i))} />
        ))}
      </ul>
    </div>
  );
}
