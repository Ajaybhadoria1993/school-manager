import { useEffect, useRef, useState } from "react";
import { CalendarCheck } from "lucide-react";
import { formatDay } from "../../utils/academicYear";
import { getApiError } from "../../utils/apiErrors";
import { monthTitle } from "../../utils/calendar";
import { cn } from "../../utils/helpers";
import { AppModal } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";
import { Skeleton } from "../ui/Skeleton";

/**
 * One person's attendance for the session, in a window (2026-12-23): a child's, a teacher's, a staff member's. The school's working days of the
 * session (the dashboard's number) and the days gone, the person's present and absent (and leave, for a teacher or staff member), the percentage,
 * Yearly or one Month. The window keeps one size whatever is open, so it never jumps.
 */

/** What one stretch of the session says: its working days (all, and gone), the person's present and absent, and the percentage. `leave` only when the person has days of leave. */
export interface Stretch {
  total: number;
  gone: number;
  present: number;
  absent: number;
  leave?: number;
  /** Of the leave, the days that were paid and the days that were not (once the school has a paid leave rule). */
  paidLeave?: number;
  unpaidLeave?: number;
  /** Of the paid leave, what half days took, and (a month) what the month could still pay. */
  paidFromHalfDays?: number;
  paidLeftInMonth?: number;
  percent: number | null;
}

/** What the school's paid leave rule gives one person for the session: the days allowed, the paid leave taken, the leave not paid, and what is left. */
export interface PaidLeaveView {
  allowed: number;
  used: number;
  unpaid: number;
  left: number;
  /** Of `used`, the days half days took. */
  usedFromHalfDays?: number;
}

export interface YearView<S extends Stretch = Stretch> {
  name: string;
  year: string;
  from: string;
  to: string;
  yearly: S;
  months: (S & { month: string })[];
  /** The person's paid leave for the session; left out (or null) while the school has no paid leave rule. */
  paidLeave?: PaidLeaveView | null;
  /** What to say under the table about the days that are nobody's to count; `scope` is whether the stretch is the whole session or a month. */
  notes: (s: S, scope: "year" | "month") => string[];
}

const percentText = (p: number | null) => (p === null ? "-" : `${p}%`);

function Figure({ label, value, tone }: { label: string; value: string | number; tone?: "success" | "danger" | "primary" | "warning" }) {
  return (
    <div className="rounded-xl border border-border bg-surface px-4 py-3">
      <p className="text-xs font-semibold text-foreground-muted">{label}</p>
      <p className={cn("text-2xl font-bold", tone === "success" && "text-success", tone === "danger" && "text-danger", tone === "primary" && "text-primary", tone === "warning" && "text-warning", !tone && "text-foreground")}>{value}</p>
    </div>
  );
}

function Figures({ label, s, withLeave }: { label: string; s: Stretch; withLeave: boolean }) {
  return (
    <div role="group" aria-label={label} className={cn("grid grid-cols-2 gap-3 sm:grid-cols-3", withLeave ? "lg:grid-cols-6" : "lg:grid-cols-5")}>
      <Figure label="Working days" value={s.total} />
      <Figure label="Days gone" value={s.gone} />
      <Figure label="Present" value={s.present} tone="success" />
      <Figure label="Absent" value={s.absent} tone="danger" />
      {withLeave && <Figure label="Leave" value={s.leave ?? 0} tone="warning" />}
      <Figure label="Attendance" value={percentText(s.percent)} tone="primary" />
    </div>
  );
}

/**
 * The paid days of leave (2026-12-23): the days the leave days took and the days the half days took, the leave not paid, and what is left. Monthly also says
 * what the month could still pay (with 1 a month, one half day leaves half a day), next to what the session has. One row, so the window keeps its size.
 */
function PaidLeave({ paid, shown, monthly }: { paid: PaidLeaveView; shown: Stretch; monthly: boolean }) {
  const taken = monthly ? (shown.paidLeave ?? 0) : paid.used;
  const byHalfDays = monthly ? (shown.paidFromHalfDays ?? 0) : (paid.usedFromHalfDays ?? 0);
  const unpaid = monthly ? (shown.unpaidLeave ?? 0) : paid.unpaid;
  return (
    <div role="group" aria-label="Paid leave" className={cn("grid grid-cols-2 gap-3 sm:grid-cols-3", monthly ? "lg:grid-cols-6" : "lg:grid-cols-5")}>
      <Figure label="Paid leave allowed in the session" value={paid.allowed} />
      <Figure label="Paid by leave days" value={taken - byHalfDays} tone="success" />
      <Figure label="Paid by half days" value={byHalfDays} tone="success" />
      <Figure label={monthly ? "Leave not paid this month" : "Leave not paid"} value={unpaid} tone={unpaid > 0 ? "danger" : undefined} />
      {monthly && <Figure label="Paid leave left this month" value={shown.paidLeftInMonth ?? 0} tone="primary" />}
      <Figure label={monthly ? "Paid leave left in the session" : "Paid leave left"} value={paid.left} tone="primary" />
    </div>
  );
}

/** The months that have begun, in the room that is left; the month being read (Monthly) is tinted. It scrolls inside, so the window never grows. */
function MonthTable({ months, picked, withLeave, withPaid }: { months: (Stretch & { month: string })[]; picked: string | null; withLeave: boolean; withPaid: boolean }) {
  const row = useRef<HTMLTableRowElement>(null);
  // The month being read may be far down the list: bring it into view.
  useEffect(() => {
    row.current?.scrollIntoView?.({ block: "nearest" });
  }, [picked]);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-border">
      <table className="w-full text-left text-sm" aria-label="Month by month">
        <thead className="sticky top-0 bg-surface-muted text-xs font-semibold text-foreground-muted">
          <tr>
            <th className="px-4 py-2.5">Month</th>
            <th className="px-4 py-2.5 text-right">Working days</th>
            <th className="px-4 py-2.5 text-right">Present</th>
            <th className="px-4 py-2.5 text-right">Absent</th>
            {withLeave && <th className="px-4 py-2.5 text-right">Leave</th>}
            {withPaid && <th className="px-4 py-2.5 text-right">Paid</th>}
            {withPaid && <th className="px-4 py-2.5 text-right">Not paid</th>}
            <th className="px-4 py-2.5 text-right">Attendance</th>
          </tr>
        </thead>
        <tbody>
          {months.map((m) => (
            <tr key={m.month} ref={m.month === picked ? row : undefined} aria-current={m.month === picked ? "true" : undefined} className={cn("border-t border-border", m.month === picked && "bg-primary-soft")}>
              <th scope="row" className="px-4 py-2.5 font-semibold text-foreground">
                {monthTitle(m.month)}
              </th>
              <td className="px-4 py-2.5 text-right">{m.gone}</td>
              <td className="px-4 py-2.5 text-right text-success">{m.present}</td>
              <td className="px-4 py-2.5 text-right text-danger">{m.absent}</td>
              {withLeave && <td className="px-4 py-2.5 text-right text-warning">{m.leave ?? 0}</td>}
              {withPaid && <td className="px-4 py-2.5 text-right text-success">{m.paidLeave ?? 0}</td>}
              {withPaid && <td className="px-4 py-2.5 text-right text-danger">{m.unpaidLeave ?? 0}</td>}
              <td className="px-4 py-2.5 text-right font-semibold">{percentText(m.percent)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type View = "yearly" | "monthly";
const VIEWS = [
  { id: "yearly", label: "Yearly" },
  { id: "monthly", label: "Monthly" },
] as const;

/** Two choices side by side in one grey holder, the open one a white raised chip: the same width and height whichever is open. */
function Segmented({ value, onChange }: { value: View; onChange: (v: View) => void }) {
  return (
    <div role="tablist" aria-label="Period" className="grid h-10 w-56 shrink-0 grid-cols-2 gap-1 rounded-xl bg-surface-muted p-1">
      {VIEWS.map((v) => (
        <button
          key={v.id}
          type="button"
          role="tab"
          aria-selected={v.id === value}
          onClick={() => onChange(v.id)}
          className={cn(
            "cursor-pointer rounded-lg text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20",
            v.id === value ? "bg-surface text-primary shadow-sm" : "text-foreground-muted hover:text-foreground"
          )}
        >
          {v.label}
        </button>
      ))}
    </div>
  );
}

function Summary<S extends Stretch>({ data }: { data: YearView<S> }) {
  const [view, setView] = useState<View>("yearly");
  const [chosen, setChosen] = useState("");
  // The month that is running is the one to open on.
  const month = data.months.find((m) => m.month === chosen) ?? data.months.at(-1);
  const monthly = view === "monthly" && !!month;
  const shown: S = monthly ? month : data.yearly;
  const withLeave = data.yearly.leave !== undefined;
  const notes = data.notes(shown, monthly ? "month" : "year");
  return (
    <>
      <p className="text-sm text-foreground-secondary">
        <span className="font-semibold text-foreground">{data.name}</span> · Session {data.year} · {formatDay(data.from)} to {formatDay(data.to)} ·{" "}
        <span className="font-semibold text-foreground">{data.yearly.total} working days</span>
      </p>
      {/* One row of one height: the month box takes the room the Yearly side leaves empty. */}
      <div className="flex h-10 items-center justify-between gap-3">
        <Segmented value={view} onChange={setView} />
        <div className={cn("w-56", !monthly && "invisible")} aria-hidden={!monthly}>
          {month && <Select aria-label="Month" options={data.months.map((m) => ({ value: m.month, label: monthTitle(m.month) }))} value={month.month} onChange={setChosen} disabled={!monthly} />}
        </div>
      </div>
      <Figures label={monthly ? "Attendance of the month" : "Attendance of the session"} s={shown} withLeave={withLeave} />
      {data.paidLeave && <PaidLeave paid={data.paidLeave} shown={shown} monthly={monthly} />}
      {data.months.length > 0 && <MonthTable months={data.months} picked={monthly ? month.month : null} withLeave={withLeave} withPaid={!!data.paidLeave} />}
      {/* Under the table and always there, so a note coming or going moves nothing above it. */}
      <p className="min-h-5 text-sm text-foreground-muted">{view === "monthly" && !month ? "No month of this session has gone yet." : notes.join(" ")}</p>
    </>
  );
}

/** The window. `data` is what the server answered, shaped as a `YearView`; while it is not there the window is already its full size. */
export function YearAttendanceDialog<S extends Stretch>({ data, error, onClose }: { data: YearView<S> | undefined; error: unknown; onClose: () => void }) {
  return (
    <AppModal title="Attendance" icon={CalendarCheck} size="lg" wide asks={false} onClose={onClose} footer={<Button onClick={onClose}>Done</Button>}>
      {/* One height for loading, an answer, a month or the year: the window does not grow or shrink as the person moves about in it. */}
      <div className="flex h-[min(34rem,62vh)] flex-col gap-4">
        {data ? (
          <Summary data={data} />
        ) : error ? (
          <p className="text-sm text-danger">{getApiError(error)?.message ?? "Could not load the attendance."}</p>
        ) : (
          <Skeleton className="h-full rounded-xl" />
        )}
      </div>
    </AppModal>
  );
}
