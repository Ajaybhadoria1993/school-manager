import { useState } from "react";
import { BookOpenText, Check, Clock, NotebookPen, UserX, X, type LucideIcon } from "lucide-react";
import type { DayDiaryItem, DiaryPart } from "../../types";
import { clock12 } from "../../utils/clock";
import { diaryTime } from "../../utils/diaryEdits";
import { cn } from "../../utils/helpers";
import { halfState, joinedTimes, subjectKey, type HalfState } from "../../utils/teachingProgress";
import { DiaryFileList } from "../classwork/DiaryFiles";

const HALVES: { part: DiaryPart; title: string; icon: LucideIcon }[] = [
  { part: "taught", title: "Class work", icon: NotebookPen },
  { part: "homework", title: "Homework", icon: BookOpenText },
];

/** What a half that was not given says. */
const MISSING: Record<Exclude<HalfState, "given">, { word: string; icon: LucideIcon | null; box: string; ink: string }> = {
  missing: { word: "Not given", icon: X, box: "border-warning-line bg-warning-soft", ink: "text-warning" },
  notyet: { word: "Not yet", icon: Clock, box: "border-border bg-surface-muted", ink: "text-foreground-muted" },
  away: { word: "Away", icon: UserX, box: "border-border bg-surface-muted", ink: "text-foreground-muted" },
  none: { word: "–", icon: null, box: "border-border bg-surface-muted", ink: "text-foreground-muted" },
};

/** The same columns for the heading and every row on a wide screen, so the words stand in a line. */
const columns = "xl:grid xl:grid-cols-[8.5rem_minmax(0,10rem)_minmax(0,1fr)_minmax(0,1fr)] xl:gap-x-4";

/** The period's time; a subject written outside the timetable has none, so the time it was written stands there. */
function TimeCell({ item }: { item: DayDiaryItem }) {
  if (item.times.length > 0) {
    return (
      <>
        {joinedTimes(item.times).map((t) => (
          <span key={t.start} className="block whitespace-nowrap">{`${clock12(t.start)} – ${clock12(t.end)}`}</span>
        ))}
      </>
    );
  }
  if (!item.entry) return <>–</>;
  return (
    <>
      <span className="block whitespace-nowrap">{diaryTime(item.entry.writtenAt)}</span>
      <span className="block text-[0.6875rem]">written</span>
    </>
  );
}

/** The words as written; a long one shows its first lines until asked for the rest, so one subject does not push the others away. */
function Words({ text, of }: { text: string; of: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 220 || text.split("\n").length > 4;
  return (
    <>
      <p className={cn("whitespace-pre-line text-sm leading-relaxed text-foreground [overflow-wrap:anywhere]", long && !open && "line-clamp-4")}>{text}</p>
      {long && (
        <button type="button" aria-expanded={open} aria-label={`${open ? "Show less" : "Show more"}, ${of}`} onClick={() => setOpen(!open)} className="mt-1 cursor-pointer text-xs font-bold text-primary hover:underline">
          {open ? "Show less" : "Show more"}
        </button>
      )}
    </>
  );
}

/** The class work or the homework of one subject: what was given, with its chapter and photos, or that it was not. */
function Half({ item, part, title, icon: Icon }: { item: DayDiaryItem; part: DiaryPart; title: string; icon: LucideIcon }) {
  const state = halfState(item, part);
  const of = `${title} of ${item.classLabel} ${item.subjectName}`;
  // A wide screen has the title over the column.
  const heading = (
    <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-foreground-muted xl:hidden">
      <Icon className="size-3.5" aria-hidden />
      {title}
    </p>
  );
  if (state !== "given") {
    const { word, icon: Mark, box, ink } = MISSING[state];
    return (
      <div role="group" aria-label={of} className={cn("min-w-0 rounded-xl border px-3 py-2.5", box)}>
        {heading}
        <p className={cn("flex items-center gap-1.5 text-sm font-semibold", ink)}>
          {Mark && <Mark className="size-4 shrink-0" aria-hidden />}
          {word}
        </p>
      </div>
    );
  }
  const entry = item.entry!;
  const at = part === "taught" ? item.chapters.findIndex((c) => c.id === entry.chapterId) : -1;
  return (
    <div role="group" aria-label={of} className="min-w-0 rounded-xl border border-success-line bg-success-soft/60 px-3 py-2.5">
      {heading}
      <div className="flex items-start gap-2">
        <span aria-hidden className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-success text-white">
          <Check className="size-3" strokeWidth={3} />
        </span>
        <div className="min-w-0 flex-1">
          {at >= 0 && <p className="text-sm font-bold text-foreground">{`${at + 1}. ${item.chapters[at].name}`}</p>}
          {entry[part] && <Words text={entry[part]} of={of} />}
          <DiaryFileList files={entry.files} part={part} />
        </div>
      </div>
    </div>
  );
}

/**
 * One teacher's day for the school to look at (2026-12-30, the owner: who gave class work and homework, who did not, and what was given, all
 * seen at once): a row per subject with the two halves beside each other, open. On a narrow screen the halves go under the class.
 */
export function TeacherDayRows({ label, items }: { label: string; items: DayDiaryItem[] }) {
  return (
    <div>
      <div aria-hidden className={cn("hidden border-t border-border bg-surface-muted px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-foreground-muted", columns)}>
        <span>Time</span>
        <span>Class</span>
        {HALVES.map(({ part, title, icon: Icon }) => (
          <span key={part} className="flex items-center gap-1.5">
            <Icon className="size-3.5" />
            {title}
          </span>
        ))}
      </div>
      <ul aria-label={label} className="divide-y divide-border border-t border-border">
        {items.map((i) => (
          <li key={subjectKey(i)} className={cn("grid gap-2.5 px-4 py-3 sm:grid-cols-2", columns)}>
            <div className="flex items-start justify-between gap-3 sm:col-span-2 xl:contents">
              <p className="order-last text-right text-xs text-foreground-muted xl:order-none xl:pt-2.5 xl:text-left">
                <TimeCell item={i} />
              </p>
              <div className="min-w-0 xl:pt-1.5">
                <p className="font-bold text-foreground">{i.classLabel}</p>
                <p className="text-sm text-foreground-secondary">{i.subjectName}</p>
              </div>
            </div>
            {HALVES.map((half) => (
              <Half key={half.part} item={i} {...half} />
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}
