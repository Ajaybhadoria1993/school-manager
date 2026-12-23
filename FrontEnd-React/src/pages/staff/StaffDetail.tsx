import { useState } from "react";
import { Link, useParams } from "react-router";
import { Briefcase, CalendarCheck, KeyRound, ListPlus, Pencil, RefreshCw, Send, UserRound } from "lucide-react";
import { DEFAULT_STAFF_RULES, type StaffDetailKey } from "../../constants/staffFields";
import { askedFields, ownAnswerText } from "../../utils/teacherOwn";
import { staffRoleLabel } from "../../constants/staffMembers";
import { useAuth } from "../../hooks/useAuth";
import { useCan } from "../../hooks/useCan";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { useGetStaffMemberQuery, useGetStaffSettingsQuery, useGiveStaffLoginMutation, useResetStaffLoginMutation } from "../../redux/api/staffApi";
import { useGetSubjectsQuery } from "../../redux/api/timetableApi";
import type { StaffMember } from "../../types";
import { formatDay } from "../../utils/academicYear";
import { getApiError } from "../../utils/apiErrors";
import { LOGIN_ACTION_LABELS, canResetLogin, emailLocked, loginActionOf } from "../../utils/loginAccess";
import { canOnSchool } from "../../utils/permissions";
import { formatMobile } from "../../utils/students";
import { PersonAttendanceDialog } from "../../components/attendance/PersonAttendanceDialog";
import { GiveLoginDialog } from "../../components/logins/GiveLoginDialog";
import { LoginStatusBadge } from "../../components/logins/LoginStatusBadge";
import { StaffMediumsBlock } from "../../components/people/StaffMediumsBlock";
import { StaffProfileCard } from "../../components/people/PersonProfileCard";
import { PersonPhotoField } from "../../components/profile/PersonPhotoField";
import { useStaffSwitch } from "../../components/staff/useStaffSwitch";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { Block, None, Row } from "../../components/teachers/DetailBlocks";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Skeleton } from "../../components/ui/Skeleton";

const linkClass =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-foreground shadow-sm transition-all duration-150 hover:border-[#cbd5e1] hover:bg-background focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";

const addressText = (a: StaffMember["address"]) => [a.line1, a.city, a.state, a.pincode].filter(Boolean).join(", ");
const crumbs = [{ label: "Staff", to: "/staff" }];

/**
 * One staff member (`/staff/:id`), as a teacher's page: everything the school keeps about them in cards (personal, job, login) with their
 * documents at the right, and Change and Make inactive / Make active at the top. The login card shows what they sign in with and its status,
 * with Give login access / Resend invitation / Send password link, and Reset login for whoever may.
 */
export default function StaffDetailPage() {
  const { id = "" } = useParams();
  const res = useGetStaffMemberQuery(id);
  const member = res.data?.data;

  if (res.isLoading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <Skeleton className="h-14 rounded-2xl" />
        <div className="grid gap-6 md:grid-cols-2">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-48 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }
  if (!member) {
    return (
      <div className="space-y-6">
        <StudentFormHeader title="Staff member" crumbs={crumbs} />
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the staff member."}</p>
          <Link to="/staff" className={linkClass}>
            All staff
          </Link>
        </Card>
      </div>
    );
  }
  return <Person member={member} />;
}

function Person({ member: m }: { member: StaffMember }) {
  // A year that is over is only looked at: no changing, logins or making inactive (the server refuses them too).
  const readOnly = useReadOnlyYear();
  const can = useCan();
  const mayChange = can("staff.edit");
  const mayAdd = can("staff.add");
  const { user } = useAuth();
  const mayReset = canOnSchool(user, "logins.reset");
  const mayEditFiles = !readOnly && mayChange;
  const active = m.status !== "inactive";
  const teachesSomething = m.alsoTeacher && m.subjectIds.length > 0;
  const subjects = useGetSubjectsQuery("all", { skip: !teachesSomething }).data?.data.items ?? [];
  const subjectNames = new Map(subjects.map((s) => [s.id, s.name]));
  const [giveLogin] = useGiveStaffLoginMutation();
  const [resetLogin] = useResetStaffLoginMutation();
  const [dialog, setDialog] = useState<"login" | "restart" | "attendance" | null>(null);
  const switching = useStaffSwitch(m);
  const role = staffRoleLabel(m.role, m.roleOther);
  // What the school asks (Staff > Manage fields): a detail it does not ask is shown only when it was filled in before.
  const settings = useGetStaffSettingsQuery().data?.data;
  const rules = { ...DEFAULT_STAFF_RULES, ...settings?.fields };
  const shown = (key: StaffDetailKey, value: unknown) => rules[key] !== "hidden" || !!value;
  const own = askedFields(settings?.customFields);

  return (
    <div className="space-y-6">
      <StudentFormHeader
        title={m.name}
        subtitle={active ? undefined : <Badge tone="neutral">Inactive</Badge>}
        crumbs={crumbs}
        actions={
          <>
            {can("attendance.staff") && (
              <Button variant="outline" onClick={() => setDialog("attendance")}>
                <CalendarCheck className="size-4" aria-hidden />
                Attendance
              </Button>
            )}
            {!readOnly && mayChange && (
              <Link to={`/staff/${m.id}/edit`} className={linkClass}>
                <Pencil className="size-4" aria-hidden />
                Change
              </Link>
            )}
            {mayChange && switching.button}
          </>
        }
      />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid min-w-0 items-start gap-6 xl:grid-cols-2">
          <Block icon={UserRound} tone="primary" title="Personal" index={0} lead={<PersonPhotoField kind="staff" id={m.id} name={m.name} canChange={mayEditFiles && active} locked={mayEditFiles && !active} />}>
            {shown("gender", m.gender) && <Row label="Gender">{m.gender ?? <None />}</Row>}
            {shown("dateOfBirth", m.dateOfBirth) && <Row label="Date of birth">{m.dateOfBirth ? formatDay(m.dateOfBirth) : <None />}</Row>}
            <Row label="Mobile">{m.mobile ? formatMobile(m.mobile) : <None />}</Row>
            {shown("email", m.email) && <Row label="Email">{m.email ?? <None />}</Row>}
            {(addressText(m.address) || (["address", "city", "state", "pincode"] as const).some((key) => rules[key] !== "hidden")) && <Row label="Address">{addressText(m.address) || <None />}</Row>}
          </Block>

          <Block icon={Briefcase} tone="navy" title="Job" index={1}>
            <Row label="Role">{m.postNumber ? `${role} ${m.postNumber.n} of ${m.postNumber.of}` : role}</Row>
            {shown("employeeCode", m.employeeCode) && <Row label="Employee code">{m.employeeCode ?? <None />}</Row>}
            {shown("designation", m.designation) && <Row label="Designation">{m.designation ?? <None />}</Row>}
            {shown("joiningDate", m.joiningDate) && <Row label="Joining date">{m.joiningDate ? formatDay(m.joiningDate) : <None />}</Row>}
            <Row label="Also teaches">{m.alsoTeacher ? "Yes" : "No"}</Row>
            {teachesSomething && <Row label="Can teach">{m.subjectIds.map((sid) => subjectNames.get(sid) ?? "A subject").join(", ")}</Row>}
          </Block>

          <Block icon={KeyRound} tone="warning" title="Login" index={2}>
            {m.login?.email && <Row label="Email">{m.login.email}</Row>}
            {m.login?.username && (
              <Row label="Username">
                <span className="font-mono">{m.login.username}</span>
              </Row>
            )}
            <Row label="Status">
              <LoginStatusBadge login={m.login} />
            </Row>
            {!readOnly && active && (mayChange || (mayReset && canResetLogin(m.login))) && (
              <div className="flex flex-wrap gap-2 pt-3">
                {mayChange && (
                  <Button variant="outline" onClick={() => setDialog("login")}>
                    <Send className="size-4" aria-hidden />
                    {LOGIN_ACTION_LABELS[loginActionOf(m.login)]}
                  </Button>
                )}
                {mayReset && canResetLogin(m.login) && (
                  <Button variant="outline" onClick={() => setDialog("restart")}>
                    <RefreshCw className="size-4" aria-hidden />
                    {LOGIN_ACTION_LABELS.restart}
                  </Button>
                )}
              </div>
            )}
          </Block>

          {own.length > 0 && (
            <Block icon={ListPlus} tone="success" title="Your own fields" index={3}>
              {own.map((f) => (
                <Row key={f.key} label={f.label}>
                  {ownAnswerText(f, m.custom?.[f.key]) ?? <None />}
                </Row>
              ))}
            </Block>
          )}

          <StaffMediumsBlock member={m} />
        </div>
        <aside className="row-start-1 lg:sticky lg:top-0 lg:row-start-auto lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
          <StaffProfileCard member={m} rules={rules} editHref={`/staff/${m.id}/edit`} mayChange={mayEditFiles} mayGive={!readOnly && mayAdd} mayOpenFiles={mayChange || mayAdd} locked={!active} />
        </aside>
      </div>

      {dialog === "attendance" && <PersonAttendanceDialog kind="staff" id={m.id} onClose={() => setDialog(null)} />}
      {dialog === "login" && (
        <GiveLoginDialog
          name={m.name}
          email={m.login?.email ?? m.email}
          action={loginActionOf(m.login)}
          locked={emailLocked(m.login)}
          send={async (email) => (await giveLogin({ id: m.id, email }).unwrap()).data.invite}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "restart" && (
        <GiveLoginDialog name={m.name} email={null} action="restart" send={async (email) => (await resetLogin({ id: m.id, email }).unwrap()).data.invite} onClose={() => setDialog(null)} />
      )}
      {switching.modals}
    </div>
  );
}
