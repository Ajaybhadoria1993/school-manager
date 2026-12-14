import { useState } from "react";
import { Activity, Clock3, Search, UserCheck, UserX } from "lucide-react";
import { BarChart } from "../../components/loginActivity/BarChart";
import { PersonActivityDialog } from "../../components/loginActivity/PersonActivityDialog";
import { StudentAvatar } from "../../components/students/StudentAvatar";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { DateRangeControl } from "../../components/ui/DateRangeControl";
import { Input } from "../../components/ui/Input";
import { PageTabs } from "../../components/ui/PageTabs";
import { Select } from "../../components/ui/Select";
import { Skeleton } from "../../components/ui/Skeleton";
import { StatCard } from "../../components/ui/StatCard";
import { useGetLoginActivityQuery } from "../../redux/api/loginActivityApi";
import type { ActivityRow, DateRange } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { ACTIVITY_SORTS, dayBars, hourBars, momentOf, sortPeople, statusOf, usedFor, type ActivitySort } from "../../utils/loginActivity";
import { todayInIndia } from "../../utils/students";

type Who = "all" | "teachers" | "staff";
const IN_TAB: Record<Who, (p: ActivityRow) => boolean> = { all: () => true, teachers: (p) => p.isTeacher, staff: (p) => p.isStaff };
const TABS: { id: Who; label: string }[] = [
  { id: "all", label: "All" },
  { id: "teachers", label: "Teachers" },
  { id: "staff", label: "Staff" },
];
const TH = "whitespace-nowrap px-4 py-3 text-left text-[13.5px] font-semibold text-foreground";
const TD = "whitespace-nowrap px-4 py-3";

/**
 * Login activity (`/login-activity`, docs/login-activity.md): for the school admin and the principal. The days and the tab (All, Teachers,
 * Staff) choose what everything below shows: the figures, the time of day and day by day charts, and each person with how long they used
 * the software. A name opens their days.
 */
export default function LoginActivityPage() {
  const [range, setRange] = useState<DateRange>(() => ({ from: todayInIndia(), to: todayInIndia() }));
  const [who, setWho] = useState<Who>("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<ActivitySort>("name");
  const [open, setOpen] = useState<(ActivityRow & { userId: string }) | null>(null);
  // Read again each minute: who is online changes without anybody saving anything.
  const res = useGetLoginActivityQuery(range, { pollingInterval: 60_000 });

  const data = res.data?.data;
  const people = data?.people ?? [];
  const word = search.trim().toLowerCase();
  const inTab = people.filter(IN_TAB[who]);
  const shown = sortPeople(
    inTab.filter((p) => !word || `${p.name} ${p.role}`.toLowerCase().includes(word)),
    sort
  );
  const manyDays = range.from !== range.to;
  const used = inTab.filter((p) => p.days > 0).length;
  const total = inTab.reduce((sum, p) => sum + p.minutes, 0);
  // The longest of the tab fills its bar, so a search does not stretch the others.
  const longest = Math.max(1, ...inTab.map((p) => p.minutes));

  return (
    <div className="space-y-6">
      <StudentFormHeader title="Login activity" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
      <DateRangeControl range={range} onChange={setRange} noFuture />

      <PageTabs label="Whom to show" tabs={TABS.map((t) => ({ ...t, count: people.filter(IN_TAB[t.id]).length }))} value={who} onChange={setWho} />

      {data && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Online now" value={inTab.filter((p) => p.online).length} icon={Activity} tone="success" />
            <StatCard label="Used the software" value={`${used} of ${inTab.length}`} icon={UserCheck} />
            <StatCard label="Did not use it" value={inTab.length - used} icon={UserX} tone="warning" />
            <StatCard label="Average time" value={usedFor(used ? Math.round(total / used) : 0)} icon={Clock3} tone="info" />
          </div>
          <div className={manyDays ? "grid gap-4 xl:grid-cols-2" : undefined}>
            {manyDays && <BarChart title="Day by day" bars={dayBars(data.trend.map((d) => ({ day: d.day, minutes: d[who].minutes })))} />}
            <BarChart title="Time of day" bars={hourBars(data.hours[who])} />
          </div>
        </>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-foreground-muted" aria-hidden />
          <Input aria-label="Search" placeholder="Search by name or role" className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="w-52">
          <Select aria-label="Sort by" value={sort} options={ACTIVITY_SORTS} onChange={(next) => setSort(next as ActivitySort)} />
        </div>
      </div>

      {res.isLoading ? (
        <Skeleton className="h-48 rounded-2xl" />
      ) : !data ? (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the login activity."}</p>
          <Button variant="outline" onClick={() => res.refetch()}>
            Try again
          </Button>
        </Card>
      ) : shown.length === 0 ? (
        <p className="rounded-2xl border border-border bg-surface px-4 py-10 text-center text-sm text-foreground-muted">{people.length === 0 ? "No teachers or staff yet." : "Nobody matches."}</p>
      ) : (
        <Card className="relative overflow-x-auto">
          <table aria-label="Login activity" className="w-full min-w-[46rem] border-collapse text-sm">
            <thead className="border-b border-border bg-background">
              <tr>
                <th scope="col" className={TH}>Name</th>
                <th scope="col" className={TH}>Status</th>
                <th scope="col" className={TH}>Active time</th>
                {manyDays && <th scope="col" className={TH}>Days used</th>}
                <th scope="col" className={TH}>Last login</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {shown.map((p) => {
                const status = statusOf(p);
                const canOpen = p.userId !== null;
                const openRow = () => p.userId && setOpen({ ...p, userId: p.userId });
                return (
                  <tr key={p.id} onClick={openRow} className={canOpen ? "cursor-pointer transition-colors hover:bg-background" : undefined}>
                    <td className={TD}>
                      <div className="flex items-center gap-3">
                        <StudentAvatar name={p.name} seed={p.id} size="sm" />
                        <div>
                          {canOpen ? (
                            <button type="button" className="cursor-pointer font-semibold text-foreground hover:underline">
                              {p.name}
                            </button>
                          ) : (
                            <span className="font-semibold text-foreground">{p.name}</span>
                          )}
                          <p className="text-xs text-foreground-muted">{p.role}</p>
                        </div>
                      </div>
                    </td>
                    <td className={TD}>
                      <Badge tone={status.tone}>{status.words}</Badge>
                    </td>
                    <td className={TD}>
                      <span className="font-semibold text-foreground">{usedFor(p.minutes)}</span>
                      <div aria-hidden className="mt-1.5 h-1.5 w-40 rounded-full bg-surface-muted">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${(p.minutes / longest) * 100}%` }} />
                      </div>
                    </td>
                    {manyDays && <td className={TD}>{p.days}</td>}
                    <td className={`${TD} text-foreground-muted`}>{p.lastLoginAt ? momentOf(p.lastLoginAt) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      {open && <PersonActivityDialog person={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
