import { useMemo, useState } from "react";
import { AlertTriangle, Banknote, CalendarCheck2, IndianRupee, RefreshCw, Scale, UserCheck } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { useGetSchoolDashboardQuery, useGetSchoolOfficeQuery } from "../../redux/api/dashboardApi";
import { attentionRows } from "../../utils/dashboard";
import { opensForDashboard } from "../../utils/dashboardLinks";
import { comparisonLabel, percentChange, pointsChange, rangeFor, rangeLabel, workingDayTag, type Days, type RangeTab } from "../../utils/dashboardRange";
import { rupees } from "../../utils/fees";
import { todayInIndia } from "../../utils/students";
import { MyLeaveCard, MyLeaveChip } from "../leaves/MyLeaveHome";
import { Badge } from "../ui/Badge";
import { Card } from "../ui/Card";
import { FreePeriodCard } from "../subscription/FreePeriodCard";
import { MyAttendanceCard } from "./MyAttendanceCard";
import { MyClasses } from "./MyClasses";
import { AbsentClassesCard } from "./school/AbsentClassesCard";
import { AcademicYearSetUp } from "./school/AcademicYearStatus";
import { AttendanceTrendCard } from "./school/AttendanceTrendCard";
import { AttentionCard } from "./school/AttentionCard";
import { ComingUpCard } from "./school/ComingUpCard";
import { DateFilter } from "./school/DateFilter";
import { changeOf, seesOffice } from "../../utils/dashboardOffice";
import { MetricCard } from "./school/MetricCard";
import { AdmissionCard, SpentOnCard } from "./school/OfficeCards";
import { SpecialDayLine } from "./SpecialDayLine";

/**
 * The home page of an approved school (2026-12-07, owner: "poora aise hi bana do", after the fuller page was "bahut confusing"). Every figure and
 * card is about the days of the filter at the top (Today, This Week, This Month, Custom) and compared with the same number of days before:
 * children and teachers present, fees in, money out and the balance; then "Needs your attention", the ONE card about right now (what waits:
 * attendance not taken, late fees, cheques, leaves, follow-ups, salary); the attendance, where the money went, admission (inquiries to new
 * students), the classes with the most absences and what is coming up. The money and the inquiries are a second request, asked only by a person
 * who may open their pages. Every number is the server's; nothing is estimated.
 */
export function SchoolDashboard() {
  const { user, tenant } = useAuth();
  // The day in India, fixed for this visit: the arrows and the tabs count from it.
  const today = useMemo(() => todayInIndia(), []);
  const [tab, setTab] = useState<RangeTab>("today");
  const [days, setDays] = useState<Days>(() => rangeFor("today", today));
  const { data, isLoading, isError, isFetching, refetch } = useGetSchoolDashboardQuery(days);
  const office = useGetSchoolOfficeQuery(days, { skip: !user || !seesOffice(user) }).data?.data;
  if (!user) return null;

  // A figure or a line leads to its page only for a person who may open it (Permissions).
  const opens = opensForDashboard(user);
  const link = (to: string) => (opens(to) ? to : null);
  const d = data?.data;
  const rows = d ? attentionRows(d.attention, { students: d.students.total, teachers: d.people.teachers, opens }) : [];
  const isToday = days.from === today && days.to === today;
  // What the figures are compared with: a day stepped away from today is "the day before", not "yesterday".
  const versus = tab === "today" && !isToday ? "day before" : comparisonLabel(tab);

  const p = d?.period;
  const money = office?.money ?? null;
  const vs = `vs ${versus}`;

  return (
    <div className="space-y-4">
      {/* The administrator: the free time the school was given. */}
      <FreePeriodCard />
      <header className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-page-heading">
              Hello {user.name.split(" ")[0]} <span aria-hidden>👋</span>
            </h1>
            {d?.academicYear && <Badge tone="primary">{d.academicYear.name}</Badge>}
            {p && <Badge tone={p.workingDays > 0 ? "success" : "neutral"}>{workingDayTag(p.workingDays, days.from === days.to)}</Badge>}
            <MyLeaveChip />
          </div>
          <p className="mt-0.5 text-sm text-foreground-muted">{isToday ? `Here's what's happening at ${tenant?.name ?? "your school"} today.` : `School performance · ${rangeLabel(days)}`}</p>
        </div>
        <DateFilter
          days={days}
          today={today}
          onDays={(next, nextTab) => {
            setTab(nextTab);
            setDays(next);
          }}
        />
      </header>

      {/* A staff member the school gave this dashboard (a principal, a receptionist...) marks their own attendance here, like on the staff home
          (2026-11-22: the staff mark themselves, the school only looks). The school admin is not a staff member; anyone else who is not one sees no card.
          A staff member who also teaches signs in as a teacher: their teacher's attendance, and their classes (2026-11-26). */}
      {user.role !== "school_admin" && <MyAttendanceCard who={user.role === "teacher" ? "teacher" : "staff"} />}
      <MyLeaveCard />
      {user.role === "teacher" && <MyClasses />}

      <AcademicYearSetUp />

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
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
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

      {d && p && (
        <>
          <div className={`grid grid-cols-2 gap-3 ${money ? "lg:grid-cols-4" : ""} ${isFetching ? "opacity-80 transition-opacity" : ""}`}>
            <MetricCard
              icon={<CalendarCheck2 className="size-[18px]" />}
              iconClass="bg-primary-soft text-primary"
              label="Students present"
              value={p.attendance.percent === null ? null : `${p.attendance.percent}%`}
              trend={(() => {
                const points = pointsChange(p.attendance.percent, p.attendance.before.percent);
                return points === null ? null : changeOf(points);
              })()}
              versus={`${vs} · ${p.attendance.absent} absent`}
              hint={pointsChange(p.attendance.percent, p.attendance.before.percent) === null && p.attendance.percent !== null ? `${p.attendance.absent} absent` : undefined}
              href={link("/attendance/students")}
            />
            <MetricCard
              icon={<UserCheck className="size-[18px]" />}
              iconClass="bg-info-soft text-info"
              label="Teachers present"
              value={p.teachers.present + p.teachers.late + p.teachers.half_day + p.teachers.absent === 0 ? null : days.from === days.to ? `${p.teachers.present + p.teachers.late + p.teachers.half_day} / ${p.teachers.present + p.teachers.late + p.teachers.half_day + p.teachers.absent}` : `${p.teachers.percent}%`}
              trend={(() => {
                const points = pointsChange(p.teachers.percent, p.teachers.before.percent);
                return points === null ? null : changeOf(points);
              })()}
              versus={vs}
              href={link("/attendance/teachers")}
            />
            {money && (
              <>
                <MetricCard
                  icon={<IndianRupee className="size-[18px]" />}
                  iconClass="bg-success-soft text-success"
                  label="Fees collected"
                  value={rupees(money.totals.fees)}
                  trend={changeOf(percentChange(money.totals.fees, money.before.fees))}
                  versus={vs}
                  href={link("/fees/students")}
                />
                <MetricCard
                  icon={<Banknote className="size-[18px]" />}
                  iconClass="bg-danger-soft text-danger"
                  label="Money spent"
                  value={rupees(money.totals.out)}
                  trend={changeOf(percentChange(money.totals.out, money.before.out), true)}
                  versus={vs}
                  href={link("/accounts/day-book")}
                />
                <MetricCard
                  icon={<Scale className="size-[18px]" />}
                  iconClass={money.totals.net < 0 ? "bg-surface text-danger" : "bg-surface text-success"}
                  pill={money.totals.net < 0 ? { text: "Overspent", good: false } : { text: "In Balance", good: true }}
                  label="Balance"
                  value={rupees(money.totals.net)}
                  href={link("/accounts/day-book")}
                  className="col-span-full"
                />
              </>
            )}
          </div>

          {isToday &&
            d.upcoming
              .filter((u) => u.kind === "special" && u.startDate <= today && u.endDate >= today)
              .map((u) => <SpecialDayLine key={u.title} today title={u.title} detail={u.detail} />)}

          {/* Two columns that each stack their own cards, so a short card leaves no hole beside a tall one. On a phone what waits comes first. */}
          <div className="grid items-start gap-4 lg:grid-cols-3">
            <div className="order-first min-w-0 space-y-4 lg:order-last">
              <AttentionCard rows={rows} />
              <AdmissionCard
                inquiries={office?.inquiries ?? null}
                students={p.students}
                description={rangeLabel(days)}
                versus={versus}
                links={{ inquiries: link("/inquiries"), students: link("/school/students") }}
              />
            </div>
            <div className="min-w-0 space-y-4 lg:col-span-2">
              <AttendanceTrendCard days={days} period={p} versus={versus} />
              <div className="grid items-start gap-4 md:grid-cols-2">
                <div className="min-w-0">
                  <AbsentClassesCard period={p} />
                </div>
                <div className="min-w-0">
                  <ComingUpCard upcoming={d.upcoming} />
                </div>
              </div>
              {money && <SpentOnCard money={money} description={rangeLabel(days)} link={link("/accounts/expenses")} />}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
