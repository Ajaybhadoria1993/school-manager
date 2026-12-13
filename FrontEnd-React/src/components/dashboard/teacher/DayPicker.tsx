import { useEffect, useRef, useState } from "react";
import { Calendar } from "@heroui/react";
import { parseDate } from "@internationalized/date";
import { I18nProvider } from "react-aria-components";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { addDays } from "../../../utils/calendar";
import { todayLabel } from "../../../utils/dashboardRange";

const arrow =
  "flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-surface-muted text-primary-deep shadow-sm transition-all hover:bg-primary hover:text-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25 active:scale-95";
const plain =
  "inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] px-3 text-sm font-semibold text-foreground-muted transition-colors hover:bg-primary-soft hover:text-primary-deep focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25";

/**
 * The day a teacher's home shows, in the look of the school dashboard's date tabs: an arrow a day back, the day said ("Today, 3 Dec"), an
 * arrow a day on, "Today" to come back, and a calendar to jump to any day.
 */
export function DayPicker({ date, today, onChange }: { date: string; today: string; onChange: (day: string) => void }) {
  const [choosing, setChoosing] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!choosing) return;
    const away = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setChoosing(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setChoosing(false);
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", key);
    };
  }, [choosing]);

  return (
    <div ref={box} className="relative w-full sm:w-auto">
      <div role="group" aria-label="Day" className="flex w-full items-center gap-1 rounded-xl border border-border bg-surface p-1 shadow-card sm:w-auto">
        <button type="button" aria-label="Previous day" title="Previous day" onClick={() => onChange(addDays(date, -1))} className={arrow}>
          <ChevronLeft className="size-4" strokeWidth={2.5} aria-hidden />
        </button>
        <span aria-live="polite" className="inline-flex h-9 flex-1 items-center justify-center whitespace-nowrap rounded-[10px] bg-primary px-3.5 text-sm font-semibold text-primary-foreground shadow-sm shadow-primary/25 sm:min-w-[10rem] sm:flex-none">
          {todayLabel(date, today)}
        </span>
        <button type="button" aria-label="Next day" title="Next day" onClick={() => onChange(addDays(date, 1))} className={arrow}>
          <ChevronRight className="size-4" strokeWidth={2.5} aria-hidden />
        </button>
        {date !== today && (
          <button type="button" onClick={() => onChange(today)} className={plain}>
            Today
          </button>
        )}
        <button type="button" aria-label="Pick a date" title="Pick a date" aria-expanded={choosing} onClick={() => setChoosing((v) => !v)} className={plain}>
          <CalendarDays className="size-4" aria-hidden />
        </button>
      </div>
      {choosing && (
        <div className="absolute right-0 top-full z-30 mt-2 rounded-xl border border-border bg-surface p-3 shadow-float">
          <I18nProvider locale="en-IN">
            <Calendar
              aria-label="Choose a day"
              value={parseDate(date)}
              onChange={(day) => {
                onChange(day.toString());
                setChoosing(false);
              }}
            >
              <Calendar.Header>
                <Calendar.YearPickerTrigger>
                  <Calendar.YearPickerTriggerHeading />
                  <Calendar.YearPickerTriggerIndicator />
                </Calendar.YearPickerTrigger>
                <Calendar.NavButton slot="previous" />
                <Calendar.NavButton slot="next" />
              </Calendar.Header>
              <Calendar.Grid>
                <Calendar.GridHeader>{(day) => <Calendar.HeaderCell>{day}</Calendar.HeaderCell>}</Calendar.GridHeader>
                <Calendar.GridBody>{(day) => <Calendar.Cell date={day} />}</Calendar.GridBody>
              </Calendar.Grid>
              <Calendar.YearPickerGrid>
                <Calendar.YearPickerGridBody />
              </Calendar.YearPickerGrid>
            </Calendar>
          </I18nProvider>
        </div>
      )}
    </div>
  );
}
