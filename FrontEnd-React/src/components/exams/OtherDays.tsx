import type { OtherDay } from "../../types";
import { weekdayDay } from "../../utils/exams";
import { timeRange } from "../../utils/sittings";

/** "Oral: Wed, 20 Jan, 12:00 PM to 1:00 PM" under a paper's subject: its oral or practical that is held on another day, or at its own time (2027-01-01). */
export function OtherDays({ days }: { days: readonly OtherDay[] | undefined }) {
  return days?.map((d) => (
    <span key={d.name} className="mt-0.5 block text-xs font-semibold text-primary-deep">
      {[`${d.name}: ${weekdayDay(d.date)}`, d.startTime && d.endTime ? timeRange({ startTime: d.startTime, endTime: d.endTime }) : null].filter(Boolean).join(", ")}
    </span>
  ));
}
