import { useStore } from "react-redux";
import { useNavigate, useSearchParams, Link } from "react-router";
import { ArrowLeftRight, Backpack, UserRoundCog, UsersRound } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { useLeaveCounts } from "../../hooks/useLeaveCounts";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { attendanceApi, useDecideStaffLeaveMutation, useGetStaffLeavesQuery } from "../../redux/api/attendanceApi";
import { useDecideLeaveMutation, useGetLeavesQuery } from "../../redux/api/classroomApi";
import type { RootState } from "../../redux/store";
import { can, canOnSchool } from "../../utils/permissions";
import { todayInIndia } from "../../utils/students";
import type { LeaveCounts, LeaveList, StaffLeaveKind } from "../../types";
import { LeaveRequests, type LeaveRow } from "../../components/leaves/LeaveRequests";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { quietButtonClass } from "../../components/ui/Button";
import { PageTabs } from "../../components/ui/PageTabs";
import { TabPanel } from "../../components/ui/TabPanel";

type Tab = "students" | "teachers" | "staff";

interface ListProps {
  list: LeaveList;
  onList: (list: LeaveList) => void;
  counts: LeaveCounts | null | undefined;
}

/** What parents sent for their children: a class teacher's classes', or every one for the people who run the school. */
function StudentLeaves(props: ListProps) {
  const { user } = useAuth();
  const res = useGetLeavesQuery(props.list);
  const [decide] = useDecideLeaveMutation();
  // A year that is over is only looked at: a leave is not answered from there (the server refuses it too).
  const answers = !useReadOnlyYear() && can(user, "leaves.decide");
  const rows = res.currentData?.data.items.map((l): LeaveRow => ({
    ...l,
    name: l.student.name,
    seed: l.student.admissionNumber || l.student.id,
    studentId: l.student.id,
    line: `${l.label} · ${l.appliedBy}`,
    canDecide: answers && l.canDecide !== false,
  }));
  return <LeaveRequests {...props} rows={rows} error={res.error} retry={res.refetch} decide={(answer) => decide(answer).unwrap()} told={(row) => `${row.name}'s parent sees the answer.`} />;
}

/** What the teachers or the staff sent from their own login. A teacher's approved leave that is not over leads to the day's Arrangements. */
function PeopleLeaves({ who, ...props }: ListProps & { who: StaffLeaveKind }) {
  const { user } = useAuth();
  const res = useGetStaffLeavesQuery({ status: props.list, who });
  const [decide] = useDecideStaffLeaveMutation();
  const running = !useReadOnlyYear();
  const answers = running && canOnSchool(user, "staffleaves.decide");
  const arranges = running && canOnSchool(user, "timetable.edit");
  const today = todayInIndia();
  const navigate = useNavigate();
  const store = useStore<RootState>();
  const arrangeOn = (date: string) => `/school/arrangements?date=${date}`;
  const firstDay = (l: { fromDate: string }) => (l.fromDate > today ? l.fromDate : today);
  /** The first day they have periods on, as the Approve window just listed them; else the first day of the leave from today. */
  const dayToArrange = (l: LeaveRow) =>
    attendanceApi.endpoints.getLeavePeriods.select(l.id)(store.getState()).data?.data.days.find((d) => d.periods.length > 0)?.date ?? firstDay(l);
  const rows = res.currentData?.data.items.map((l): LeaveRow => ({
    ...l,
    seed: l.personId,
    line: l.roleLabel,
    canDecide: answers,
    hasPeriods: l.kind === "teacher" && l.toDate >= today,
    extra: arranges && l.kind === "teacher" && l.status === "approved" && l.toDate >= today && (
      <Link to={arrangeOn(firstDay(l))} className={quietButtonClass}>
        <ArrowLeftRight className="size-4" aria-hidden />
        Arrange periods
      </Link>
    ),
  }));
  return (
    <LeaveRequests
      {...props}
      rows={rows}
      error={res.error}
      retry={res.refetch}
      decide={(answer) => decide(answer).unwrap()}
      told={(row, status) => `${row.name} sees the answer${status === "approved" ? ", and the days are Leave in the attendance." : "."}`}
      next={(row, status) => (arranges && status === "approved" && row.hasPeriods ? { label: "Arrange periods", icon: ArrowLeftRight, go: () => void navigate(arrangeOn(dayToArrange(row))) } : undefined)}
    />
  );
}

/**
 * Leave (`/leaves`, 2026-12-30, the owner: "leave ka ek hi tab banao, wahan student, teacher aur staff ki leave ke tab"): every leave the school answers
 * on one page, a tab for each kind of person with the number waiting. The number is also on the menu. A class teacher sees only the children of
 * their classes: no tabs, and the page is called Student leave. The tab and the list are in the address.
 */
export default function LeavesPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const { counts } = useLeaveCounts();
  const wide = useMediaQuery("(min-width: 640px)");
  const seesPeople = canOnSchool(user, "staffleaves.view");

  const tabs = [
    ...(can(user, "leaves.view") || !seesPeople ? [{ id: "students" as const, label: "Students", icon: wide ? Backpack : undefined, count: counts?.students?.new }] : []),
    ...(seesPeople
      ? [
          { id: "teachers" as const, label: "Teachers", icon: wide ? UsersRound : undefined, count: counts?.teachers?.new },
          { id: "staff" as const, label: "Staff", icon: wide ? UserRoundCog : undefined, count: counts?.staff?.new },
        ]
      : []),
  ];
  const tab: Tab = tabs.find((t) => t.id === params.get("tab"))?.id ?? tabs[0].id;
  const asked = params.get("list");
  const list: LeaveList = asked === "late" || asked === "all" ? asked : "new";

  /** Another tab starts at its new requests. */
  const open = (next: { tab: Tab; list?: LeaveList }) => setParams({ ...(next.tab === tabs[0].id ? {} : { tab: next.tab }), ...(next.list && next.list !== "new" ? { list: next.list } : {}) }, { replace: true });
  const shared: ListProps = { list, onList: (next) => open({ tab, list: next }), counts: counts?.[tab] };

  return (
    <div className="space-y-5">
      <StudentFormHeader title={seesPeople ? "Leave" : "Student leave"} crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
      {seesPeople && <PageTabs variant="card" label="Whose leave" value={tab} onChange={(next) => open({ tab: next })} tabs={tabs} className="max-sm:[&_button]:px-2" />}
      <TabPanel tab={tab}>{tab === "students" ? <StudentLeaves {...shared} /> : <PeopleLeaves key={tab} who={tab === "teachers" ? "teacher" : "staff"} {...shared} />}</TabPanel>
    </div>
  );
}
