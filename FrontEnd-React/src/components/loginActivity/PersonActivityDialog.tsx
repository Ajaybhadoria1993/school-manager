import { Activity } from "lucide-react";
import { useGetPersonActivityQuery } from "../../redux/api/loginActivityApi";
import type { ActivityRow } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { addDays } from "../../utils/calendar";
import { stampDay } from "../../utils/dateRange";
import { dayBars, hourBars, timeOf, usedFor } from "../../utils/loginActivity";
import { todayInIndia } from "../../utils/students";
import { AppModal } from "../ui/AppModal";
import { Skeleton } from "../ui/Skeleton";
import { BarChart } from "./BarChart";

const PLATFORM = { web: "Web", app: "App" } as const;

/** One person's last 30 days: the totals, day by day and time of day charts, then when they used the software each day and each sign-in. */
export function PersonActivityDialog({ person, onClose }: { person: ActivityRow & { userId: string }; onClose: () => void }) {
  const to = todayInIndia();
  const res = useGetPersonActivityQuery({ userId: person.userId, from: addDays(to, -29), to });
  const days = res.data?.data.days;
  const total = days?.reduce((sum, d) => sum + d.minutes, 0) ?? 0;
  const minutesOn = new Map(days?.map((d) => [d.day, d.minutes]));
  // A day with no use stands empty in the chart, so the gaps show.
  const month = Array.from({ length: 30 }, (_, i) => addDays(to, i - 29)).map((day) => ({ day, minutes: minutesOn.get(day) ?? 0 }));

  return (
    <AppModal title={person.name} icon={Activity} size="lg" onClose={onClose}>
      <p className="text-sm text-foreground-muted">{person.role} · Last 30 days</p>
      {res.isLoading ? (
        <Skeleton className="h-32 rounded-xl" />
      ) : !days ? (
        <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load."}</p>
      ) : days.length === 0 ? (
        <p className="py-6 text-center text-sm text-foreground-muted">Not used in the last 30 days.</p>
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-3">
            {[
              { label: "Total time", value: usedFor(total) },
              { label: "Days used", value: String(days.length) },
              { label: "Average a day", value: usedFor(Math.round(total / days.length)) },
            ].map((figure) => (
              <div key={figure.label} className="rounded-xl bg-surface-muted px-3 py-2.5">
                <dt className="text-xs text-foreground-muted">{figure.label}</dt>
                <dd className="mt-0.5 text-base font-semibold text-foreground">{figure.value}</dd>
              </div>
            ))}
          </dl>
          <BarChart title="Day by day" bars={dayBars(month)} />
          <BarChart title="Time of day" bars={hourBars(res.data!.data.hours)} />
          <ul className="divide-y divide-border">
          {days.map((d) => (
            <li key={d.day} className="py-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-semibold text-foreground">{stampDay(d.day)}</span>
                <span className="text-sm font-semibold text-foreground">{usedFor(d.minutes)}</span>
              </div>
              <p className="mt-1 text-sm text-foreground-muted">{`${timeOf(d.firstAt)} to ${timeOf(d.lastAt)}`}</p>
              {d.logins.length > 0 && <p className="mt-0.5 text-sm text-foreground-muted">{`Signed in ${d.logins.map((l) => `${timeOf(l.at)} (${PLATFORM[l.platform]})`).join(", ")}`}</p>}
            </li>
          ))}
          </ul>
        </>
      )}
    </AppModal>
  );
}
