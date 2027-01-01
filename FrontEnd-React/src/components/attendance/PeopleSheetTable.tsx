import { dayCount, dayLook, isLowPercent, isWeekRange, lateText, markedAbsent, percentText, showsEveryDay, weekdayLetter } from "../../utils/attendance";
import { shortDay } from "../../utils/calendar";
import { clock12 } from "../../utils/exams";
import { cn } from "../../utils/helpers";
import type { AttendanceStatus, SheetDay, TeacherDayStatus, TeacherSheetRow } from "../../types";
import { Undo2 } from "lucide-react";
import { useState } from "react";
import { useAsk } from "../ui/useAsk";
import { MARKS, isLit, markTip } from "./marks";
import { PersonMarkDialog, type AskedMark, type MarkDetails } from "./PersonMarkDialog";
import { PersonFace } from "../teachers/AdultAvatar";

/** The marks that ask a reason first (and a leave its days). */
const ASKS: readonly PersonMark[] = ["absent", "half_day", "leave"];

/** What the school may mark for a person on one day (2026-12-26): P, A, L (today only: late is now), H, Lv. */
export type PersonMark = AttendanceStatus;

/** The marks of the one-day sheet, for whoever has `attendance.markPeople`. `busy` is the person whose mark is being saved. */
export interface SheetMarking {
  date: string;
  today: string;
  busy: string | null;
  /** Saves a mark; Absent, Half day and Leave come with their reason (and a leave with its days). True when it was saved. */
  onMark: (row: TeacherSheetRow, mark: PersonMark, details?: MarkDetails) => Promise<boolean>;
  /** Takes the school's last mark of the day back (a click by mistake). */
  onUndo: (row: TeacherSheetRow) => void;
}

/** The reason of a day: the school's note (Absent, Half day, Leave), or why they left early when they said it themselves. */
const reasonOf = (r: TeacherSheetRow["records"][number]) => r.note?.trim() || r.leftReason?.trim() || null;

/** A day with nothing to mark: school is shut for them, or they were not on the books yet, or it has not come. */
const NOTHING_TO_MARK: readonly TeacherDayStatus[] = ["off", "holiday", "before", "added_late", "upcoming"];

/**
 * The five buttons of one person's day, like a child's (2026-12-26, the owner: "jese student m h p a l lv"). A day they marked themselves (the
 * app, the QR) shows its mark lit and cannot be changed here; any other day (not marked, absent once school ended, marked by the school) takes a
 * click. Late is only for today: it is "came now".
 */
function MarkButtons({ row, marking, onAsk }: { row: TeacherSheetRow; marking: SheetMarking; onAsk: (mark: AskedMark) => void }) {
  const sure = useAsk();
  const record = row.records[0];
  if (!record || NOTHING_TO_MARK.includes(record.status)) return <span className="text-foreground-muted">–</span>;
  const own = record.source === "self";
  // Lit only when there is a mark on the books (an absence worked out after school ended is not one yet).
  const lit: AttendanceStatus | null = record.source ? (record.status as AttendanceStatus) : null;
  const choices = MARKS.filter((m) => m.value !== "late" || marking.date === marking.today || lit === "late");
  const busy = marking.busy === row.id;
  const press = (m: (typeof MARKS)[number]) => {
    if (ASKS.includes(m.value)) onAsk(m.value as AskedMark);
    else if (lit === m.value) return;
    // Over a mark already there it asks first (2027-01-01, the owner); the first mark of the day is one click.
    else if (lit) sure.ask({ say: `${row.name} will be marked ${m.label.toLowerCase()} in place of ${MARKS.find((x) => isLit(lit, x.value))?.label.toLowerCase() ?? "the mark there now"}.`, yes: "Yes, change" }, () => marking.onMark(row, m.value));
    else void marking.onMark(row, m.value);
  };
  return (
    <div role="group" aria-label={`Attendance of ${row.name}`} className="flex items-center gap-1.5">
      {choices.map((m) => {
        const on = !!lit && isLit(lit, m.value);
        return (
          <button
            key={m.value}
            type="button"
            aria-label={m.label}
            aria-pressed={on}
            title={own ? `${markTip(m)} (marked by themselves)` : markTip(m)}
            disabled={own || busy}
            onClick={() => press(m)}
            className={cn(
              "inline-flex h-9 min-w-9 items-center justify-center rounded-lg border px-2 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 disabled:cursor-not-allowed",
              on ? m.on : "border-border bg-surface text-foreground-muted hover:border-primary/40 hover:text-foreground",
              own && !on && "opacity-40",
              busy && "opacity-60"
            )}
          >
            {m.letter}
          </button>
        );
      })}
      {/* At the end of the line (2026-12-26, the owner: "galti s kisi ko click kr diya to undo"): the school's last mark goes, the day is as it was. */}
      {record.canUndo && (
        <button
          type="button"
          aria-label={`Undo the last mark of ${row.name}`}
          title="Undo: put back the mark before this one"
          disabled={busy}
          onClick={() => sure.ask({ say: `The last mark of ${row.name} will be taken back.`, yes: "Yes, undo" }, () => marking.onUndo(row))}
          className="ml-1 inline-flex h-9 items-center gap-1 rounded-lg border border-border bg-surface px-2 text-xs font-semibold text-foreground-muted transition-colors hover:border-primary/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 disabled:opacity-60"
        >
          <Undo2 className="size-3.5" aria-hidden />
          Undo
        </button>
      )}
      {/* The reason given, in the room on the right (2026-12-27, the owner). */}
      {reasonOf(record) && (
        <span title={reasonOf(record)!} className="ml-2 min-w-0 max-w-[20rem] truncate text-sm text-foreground">
          {reasonOf(record)}
        </span>
      )}
      {sure.dialog}
    </div>
  );
}

const WEEKDAY_NAME = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const TH = "whitespace-nowrap px-2.5 py-3 text-left text-[13.5px] font-semibold text-foreground";

/**
 * The sheet of the people who mark themselves present (the teachers; the staff, 2026-11-22), for the days read. For one day each person's
 * status, the time they came and how late; for a week (up to 7 days) a column for each day with the mark AND the time; for up to a month a
 * column for each day (P, L, A, H for a holiday; the time is in the hover) and the counts. A name opens that person's days (`onOpen`). Under the
 * name: a staff member's department, the post and the code. With `marking`, one day has a Mark column (P, A, L, H, Lv: 2026-12-26).
 */
export function PeopleSheetTable({ rows, days, from, to, person, label, onOpen, marking }: { rows: TeacherSheetRow[]; days: SheetDay[]; from: string; to: string; person: string; label: string; onOpen: (id: string) => void; marking?: SheetMarking }) {
  const oneDay = days.length === 1;
  const marks = oneDay && marking ? marking : null;
  // The person and the mark whose reason (and leave days) is being asked.
  const [asking, setAsking] = useState<{ row: TeacherSheetRow; mark: AskedMark } | null>(null);
  const grid = !oneDay && showsEveryDay(dayCount(from, to));
  // A week or less: each day's cell has the time the person came under the mark.
  const week = grid && isWeekRange(dayCount(from, to));
  return (
    <div className="overflow-x-auto rounded-[var(--radius-card)] border border-border bg-surface shadow-card">
      <table aria-label={label} className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-surface-muted/60">
            <th scope="col" className={TH}>
              {person}
            </th>
            {oneDay ? (
              <>
                <th scope="col" className={TH}>
                  Status
                </th>
                <th scope="col" className={TH}>
                  Came at
                </th>
                <th scope="col" className={TH}>
                  Left at
                </th>
                <th scope="col" className={TH}>
                  Time
                </th>
                {marks && (
                  <th scope="col" className={TH}>
                    Mark
                  </th>
                )}
              </>
            ) : (
              <>
                {grid &&
                  days.map((d) => (
                    <th
                      key={d.date}
                      scope="col"
                      aria-label={`${WEEKDAY_NAME[d.weekday]} ${shortDay(d.date)}${d.holiday ? `, Holiday: ${d.holiday}` : !d.working ? ", school is off" : ""}`}
                      className={cn(
                        "text-center font-bold leading-tight text-foreground-muted",
                        week ? "min-w-20 px-2 py-2.5 text-xs" : "px-1 py-2 text-[11px]",
                        d.holiday && "bg-info-soft text-info",
                        !d.working && !d.holiday && "opacity-50"
                      )}
                    >
                      <span className="block">{week ? WEEKDAY_NAME[d.weekday] : weekdayLetter(d.weekday)}</span>
                      <span className="block">{d.date.slice(8)}</span>
                    </th>
                  ))}
                <th scope="col" className={TH}>
                  Present
                </th>
                <th scope="col" className={TH}>
                  Late
                </th>
                <th scope="col" className={TH}>
                  Half day
                </th>
                <th scope="col" className={TH}>
                  Absent
                </th>
                <th scope="col" className={TH}>
                  Not marked
                </th>
                <th scope="col" className={TH}>
                  %
                </th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.id} className="border-t border-surface-muted hover:bg-background">
              <td className="px-3 py-2">
                {/* Their photo, else a grown-up of their gender (2026-12-27, the owner: like the students', not a child's face). */}
                <span className="flex min-w-0 items-center gap-2.5">
                  <PersonFace gender={t.gender} photo={t.photo} name={t.name} />
                  <span className="min-w-0">
                    <button type="button" onClick={() => onOpen(t.id)} className="block max-w-[14rem] truncate text-left font-bold text-foreground hover:text-primary-deep focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20">
                      {t.name}
                    </button>
                    {(t.department || t.designation || t.employeeCode) && (
                      <span className="block text-xs text-foreground-muted">{[t.department?.label, t.designation, t.employeeCode].filter(Boolean).join(" · ")}</span>
                    )}
                  </span>
                </span>
              </td>
              {oneDay ? (
                <>
                  <td className="px-3 py-2">
                    <span className={cn("inline-flex h-6 items-center rounded-full px-2.5 text-xs font-bold", dayLook(t.records[0]).tone)}>{dayLook(t.records[0]).label}</span>
                    {/* Without the Mark column the reason is under the status. */}
                    {!marks && reasonOf(t.records[0]) && <span className="mt-0.5 block max-w-[16rem] truncate text-xs text-foreground-muted">{reasonOf(t.records[0])}</span>}
                  </td>
                  <td className="px-3 py-2 font-semibold text-foreground">{t.records[0].checkedInTime ? clock12(t.records[0].checkedInTime) : <span className="text-foreground-muted">–</span>}</td>
                  <td className="px-3 py-2 font-semibold text-foreground">{t.records[0].checkedOutTime ? clock12(t.records[0].checkedOutTime) : <span className="text-foreground-muted">–</span>}</td>
                  <td className={cn("px-3 py-2", t.records[0].status === "late" ? "font-semibold text-warning" : "text-foreground-muted")}>{lateText(t.records[0].lateByMinutes) || "–"}</td>
                  {marks && (
                    <td className="px-3 py-2">
                      <MarkButtons row={t} marking={marks} onAsk={(mark) => setAsking({ row: t, mark })} />
                    </td>
                  )}
                </>
              ) : (
                <>
                  {grid &&
                    t.records.map((r) => {
                      const look = dayLook(r);
                      const said = `${t.name}, ${shortDay(r.date)}: ${r.checkedInTime ? `${look.label} at ${clock12(r.checkedInTime)}${r.checkedOutTime ? `, left at ${clock12(r.checkedOutTime)}` : ""}` : r.status === "holiday" ? `Holiday: ${days.find((d) => d.date === r.date)?.holiday}` : look.label}${
                        r.status === "late" || r.status === "present" ? `, ${lateText(r.lateByMinutes)}` : ""
                      }`;
                      return (
                        <td key={r.date} className={cn("text-center", week ? "px-2 py-2" : "px-px py-1.5")}>
                          <span aria-label={said} title={said} className={cn("inline-flex h-6 min-w-6 items-center justify-center rounded-md px-0.5 text-[11px] font-bold", look.tone)}>
                            {look.letter}
                          </span>
                          {/* A week has the room: the time the person came is written under the mark (amber when late). */}
                          {week && r.checkedInTime && (
                            <span className={cn("mt-0.5 block whitespace-nowrap text-[11px] font-semibold", r.status === "late" ? "text-warning" : "text-foreground-muted")}>{clock12(r.checkedInTime)}</span>
                          )}
                          {week && r.checkedOutTime && <span className="block whitespace-nowrap text-[11px] text-foreground-muted">{clock12(r.checkedOutTime)}</span>}
                        </td>
                      );
                    })}
                  <td aria-label={`Present: ${t.tally.present}`} className="px-3 py-2 font-semibold text-success">
                    {t.tally.present}
                  </td>
                  <td aria-label={`Late: ${t.tally.late}`} className="px-3 py-2 font-semibold text-warning">
                    {t.tally.late}
                  </td>
                  <td aria-label={`Half day: ${t.tally.half_day}`} className="px-3 py-2 font-semibold text-half">
                    {t.tally.half_day}
                  </td>
                  <td aria-label={`Absent: ${markedAbsent(t.tally)}`} className="px-3 py-2 font-semibold text-danger">
                    {markedAbsent(t.tally)}
                  </td>
                  <td aria-label={`Not marked: ${t.tally.not_marked ?? 0}`} className="px-3 py-2 font-semibold text-warning">
                    {t.tally.not_marked ?? 0}
                  </td>
                  <td aria-label="Percentage" title={isLowPercent(t.tally.percent) ? "Below 75%" : undefined} className={cn("px-3 py-2 font-bold", isLowPercent(t.tally.percent) ? "text-danger" : "text-foreground")}>
                    {percentText(t.tally.percent)}
                  </td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {asking && marks && (
        <PersonMarkDialog
          row={asking.row}
          mark={asking.mark}
          date={marks.date}
          busy={marks.busy === asking.row.id}
          onClose={() => setAsking(null)}
          onSave={async (details) => {
            if (await marks.onMark(asking.row, asking.mark, details)) setAsking(null);
          }}
        />
      )}
    </div>
  );
}
