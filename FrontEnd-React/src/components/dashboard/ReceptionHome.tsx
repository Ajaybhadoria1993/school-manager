import { clock12 } from "../../utils/clock";
import { useState } from "react";
import { AlertTriangle, CalendarCheck2, IndianRupee, MessageSquarePlus, RefreshCw, UserCheck, Users } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { useGetReceptionDashboardQuery } from "../../redux/api/dashboardApi";
import { opensForDashboard } from "../../utils/dashboardLinks";
import { rangeLabel } from "../../utils/dashboardRange";
import { rupees } from "../../utils/fees";
import type { PeopleToday } from "../../types";
import { todayInIndia } from "../../utils/students";
import { MyLeaveCard, MyLeaveChip } from "../leaves/MyLeaveHome";
import { Card } from "../ui/Card";
import { DayStepper } from "../ui/DayStepper";
import { MyAttendanceCard } from "./MyAttendanceCard";
import { AbsentChildrenCard, FollowUpsCard, PeopleTodayCard } from "./reception/ReceptionCards";
import { ComingUpCard } from "./school/ComingUpCard";
import { MetricCard } from "./school/MetricCard";

/** "4 not in yet · 2 away": only the parts that have someone. */
const peopleHint = (d: PeopleToday) =>
  [d.counts.not_in && `${d.counts.not_in} not in yet`, d.counts.absent + d.counts.leave && `${d.counts.absent + d.counts.leave} away`].filter(Boolean).join(" · ") || "Everyone is in";

/**
 * The receptionist's home (2026-12-07, owner: "reception ke dashboard me batao kaun se bachche aaye, teacher staff sab ka dikhe, aur reception ki jo
 * important cheezein hain wo dikhao"). One day, today to start with (any day since 2026-12-12), in one request: who came (children, teachers, staff), the absent children with the parent to
 * call, the classes not marked yet, the follow-up calls due, the fees taken today and what is coming up. A part she may not open is not shown.
 * Live: any attendance, inquiry or fee saved anywhere reads it again.
 */
export function ReceptionHome() {
  const { user, tenant } = useAuth();
  const today = todayInIndia();
  const [date, setDate] = useState(today);
  const isToday = date === today;
  // Today is asked without a day, so the server's own day counts.
  const { currentData: data, isLoading: first, isError, isFetching, refetch } = useGetReceptionDashboardQuery(isToday ? undefined : date);
  const isLoading = first || (isFetching && !data);
  if (!user) return null;
  const opens = opensForDashboard(user);
  const link = (to: string) => (opens(to) ? to : null);
  const d = data?.data;
  const s = d?.students;
  const noSchool = isToday ? "No school today" : "No school on this day";
  const counted = s ? s.counts.present + s.counts.late + s.counts.half_day + s.counts.absent + s.counts.leave : 0;
  const figures = d ? [s, d.teachers, d.staff, d.fees, d.inquiries].filter(Boolean).length : 0;

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
        <h1 className="text-page-heading">
          Hello {user.name.split(" ")[0]} <span aria-hidden>👋</span>
        </h1>
        <p className="mt-0.5 text-sm text-foreground-muted">
          {d
            ? [rangeLabel({ from: d.date, to: d.date }), d.day.holiday ? `Holiday: ${d.day.holiday}` : !d.day.working ? noSchool : d.day.start && d.day.end ? `School ${clock12(d.day.start)} – ${clock12(d.day.end)}` : null]
                .filter(Boolean)
                .join(" · ")
            : `The front desk of ${tenant?.name ?? "your school"}`}
        </p>
        <div className="mt-2 empty:hidden">
          <MyLeaveChip />
        </div>
        </div>
        <DayStepper id="reception-day" label="Date" value={date} onChange={setDate} max={today} jump={{ label: "Today", value: today }} />
      </header>

      <MyAttendanceCard who="staff" />
      <MyLeaveCard />

      {isLoading && <p role="status" className="sr-only">Loading the dashboard</p>}

      {isError && !d && (
        <Card role="alert" className="flex flex-wrap items-center gap-3 border-danger-line bg-danger-soft px-5 py-4">
          <AlertTriangle className="size-5 shrink-0 text-danger" aria-hidden />
          <p className="flex-1 text-sm font-semibold text-danger">Could not load the dashboard</p>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="inline-flex items-center gap-1.5 rounded-lg border border-danger-line bg-surface px-3 py-1.5 text-sm font-semibold text-foreground hover:bg-background disabled:opacity-60"
          >
            <RefreshCw className={`size-4 ${isFetching ? "animate-spin" : ""}`} aria-hidden />
            Retry
          </button>
        </Card>
      )}

      {isLoading && (
        <div aria-hidden className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <Card key={i} className="h-24 animate-pulse" />
            ))}
          </div>
          <div className="grid gap-5 lg:grid-cols-3">
            <Card className="h-72 animate-pulse lg:col-span-2" />
            <Card className="h-72 animate-pulse" />
          </div>
        </div>
      )}

      {d && (
        <>
          <div className={`grid grid-cols-2 gap-3 [&>*:last-child:nth-child(odd)]:col-span-2 lg:[&>*:last-child:nth-child(odd)]:col-span-1 ${figures >= 5 ? "lg:grid-cols-5" : figures >= 3 ? "lg:grid-cols-4" : ""}`}>
            {s && (
              <MetricCard
                icon={<CalendarCheck2 className="size-[18px]" />}
                iconClass="bg-primary-soft text-primary"
                label="Students present"
                value={counted === 0 ? null : `${s.counts.present + s.counts.late + s.counts.half_day} / ${counted}`}
                hint={
                  counted === 0
                    ? d.day.working
                      ? "Not marked yet"
                      : noSchool
                    : [`${s.counts.absent} absent`, s.notTaken.length > 0 && `${s.notTaken.length} not marked`].filter(Boolean).join(" · ")
                }
                href={link("/attendance/students")}
              />
            )}
            {d.teachers && (
              <MetricCard
                icon={<UserCheck className="size-[18px]" />}
                iconClass="bg-info-soft text-info"
                label="Teachers in"
                value={d.teachers.total === 0 ? null : `${d.teachers.counts.present + d.teachers.counts.late + d.teachers.counts.half_day} / ${d.teachers.total}`}
                hint={d.teachers.total === 0 ? noSchool : peopleHint(d.teachers)}
                href={link("/attendance/teachers")}
              />
            )}
            {d.staff && (
              <MetricCard
                icon={<Users className="size-[18px]" />}
                iconClass="bg-warning-soft text-warning"
                label="Staff in"
                value={d.staff.total === 0 ? null : `${d.staff.counts.present + d.staff.counts.late + d.staff.counts.half_day} / ${d.staff.total}`}
                hint={d.staff.total === 0 ? noSchool : peopleHint(d.staff)}
                href={link("/attendance/staff")}
              />
            )}
            {d.fees && (
              <MetricCard
                icon={<IndianRupee className="size-[18px]" />}
                iconClass="bg-success-soft text-success"
                label={isToday ? "Fees today" : "Fees taken"}
                value={rupees(d.fees.collected)}
                hint={`${d.fees.receipts} receipt${d.fees.receipts === 1 ? "" : "s"}`}
                href={link("/fees/students")}
              />
            )}
            {d.inquiries && (
              <MetricCard
                icon={<MessageSquarePlus className="size-[18px]" />}
                iconClass="bg-danger-soft text-danger"
                label="New inquiries"
                value={String(d.inquiries.today)}
                hint={`${d.inquiries.followUpsDue} call${d.inquiries.followUpsDue === 1 ? "" : "s"} due`}
                href={link("/inquiries")}
              />
            )}
          </div>

          <div className="grid items-start gap-5 lg:grid-cols-3">
            <div className="min-w-0 space-y-5 lg:col-span-2">
              {s && <AbsentChildrenCard students={s} link={link("/attendance/students")} />}
              <PeopleTodayCard teachers={d.teachers} staff={d.staff} links={{ teachers: link("/attendance/teachers"), staff: link("/attendance/staff") }} />
            </div>
            <div className="min-w-0 space-y-5">
              {d.inquiries && <FollowUpsCard inquiries={d.inquiries} today={d.date} link={link("/inquiries")} />}
              {d.upcoming && <ComingUpCard upcoming={d.upcoming} />}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
