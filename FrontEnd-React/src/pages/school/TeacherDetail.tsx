import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { FilePen, BookOpen, Briefcase, CalendarDays, KeyRound, ListPlus, LogOut, Pencil, Repeat2, RotateCcw, Send, UserRound, RefreshCw } from "lucide-react";
import { employmentLabel } from "../../constants/teachers";
import { useMedium } from "../../hooks/useMedium";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { useTeacherBase } from "../../hooks/useTeacherBase";
import { DAY_SHORT } from "../../constants/timetable";
import { useGetSubjectsQuery, useGetTeacherQuery, useGetTeacherSettingsQuery, useGiveTeacherLoginMutation, useResetTeacherLoginMutation } from "../../redux/api/timetableApi";
import { formatDay } from "../../utils/academicYear";
import { getApiError } from "../../utils/apiErrors";
import { askedFields, ownAnswerText } from "../../utils/teacherOwn";
import { formatMobile } from "../../utils/students";
import type { Teacher } from "../../types";
import { Block, None, Row } from "../../components/teachers/DetailBlocks";
import { BringBackTeacherModal } from "../../components/teachers/BringBackTeacherModal";
import { LeaveTeacherModal } from "../../components/teachers/LeaveTeacherModal";
import { TeacherClassesBlock } from "../../components/teachers/TeacherClassesBlock";
import { useCan } from "../../hooks/useCan";
import { TeacherMediumsBlock } from "../../components/teachers/TeacherMediumsBlock";
import { GiveLoginDialog } from "../../components/logins/GiveLoginDialog";
import { LOGIN_ACTION_LABELS, canResetLogin, emailLocked, loginActionOf } from "../../utils/loginAccess";
import { LoginStatusBadge } from "../../components/logins/LoginStatusBadge";
import { ReplaceTeacherDialog } from "../../components/teachers/ReplaceTeacherDialog";
import { PersonPhotoField } from "../../components/profile/PersonPhotoField";
import { ResumeField } from "../../components/profile/ResumeField";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Skeleton } from "../../components/ui/Skeleton";

const linkClass =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-foreground shadow-sm transition-all duration-150 hover:border-[#cbd5e1] hover:bg-background focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";

const addressText = (a: Teacher["address"]) => [a.line1, a.city, a.state, a.pincode].filter(Boolean).join(", ");

/**
 * One teacher (`/teachers/:id` from Teacher, `/school/teachers/:id` from Manage Teacher): the classes they are given (class teacher of,
 * the subjects they teach, Assign class), then everything the school keeps about them in four cards (personal, job, teaching, login),
 * with Week, Change and the teacher leaving (or coming back) at the top. The login card (2026-11-26) shows what they sign in with (their
 * email; an older login's username) and its status (Pending until the invitation is opened, Active, Closed), with Give login access /
 * Resend invitation / Send password link, and for the school admin Reset login (another email for a login whose password is set). The school
 * never sees or sets a password.
 */
export default function TeacherDetailPage() {
  // A year that is over is only looked at: no Change, Give classes, Has left, login changes (the server refuses them too).
  const readOnly = useReadOnlyYear();
  // Changing a teacher, their classes and their login is a permission of its own (the school's Permissions page).
  const can = useCan();
  const mayChange = can("teachers.edit");
  // A photo and a resume: those who may change a teacher; for one who left the buttons stay, switched off.
  const mayEditFiles = !readOnly && mayChange;
  // Only the administrator sees every medium of the school, and a school with one medium has none to add a teacher to.
  const medium = useMedium();
  const { id = "" } = useParams();
  const { base, label } = useTeacherBase();
  const res = useGetTeacherQuery(id);
  const subjectNames = new Map((useGetSubjectsQuery("all").data?.data.items ?? []).map((s) => [s.id, s.name]));
  const [giveLogin] = useGiveTeacherLoginMutation();
  const [resetLogin] = useResetTeacherLoginMutation();
  // The school's own fields the school asks (Teacher > Fields): a card of their answers.
  const own = askedFields(useGetTeacherSettingsQuery().data?.data.customFields);
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<"login" | "restart" | "leave" | "replace" | "back" | null>(null);
  const t = res.data?.data;
  const crumbs = [{ label, to: base }];

  if (res.isLoading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <Skeleton className="h-14 rounded-2xl" />
        <div className="grid gap-6 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-48 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  if (!t) {
    return (
      <div className="space-y-6">
        <StudentFormHeader title="Teacher" crumbs={crumbs} />
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the teacher."}</p>
          <Link to={base} className={linkClass}>
            All teachers
          </Link>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <StudentFormHeader
        title={t.name}
        subtitle={t.isActive ? undefined : <Badge tone="warning">Left</Badge>}
        crumbs={crumbs}
        actions={
          <>
            {t.isActive ? (
              <>
                {can("timetable.edit") && (
                  <Link to={`/school/timetable/teacher/${t.id}`} className={linkClass}>
                    <CalendarDays className="size-4" aria-hidden />
                    Week
                  </Link>
                )}
                {!readOnly && mayChange && (
                  <>
                    <Link to={`${base}/${t.id}/edit`} className={linkClass}>
                      <Pencil className="size-4" aria-hidden />
                      Change
                    </Link>
                    {t.load.sections > 0 && (
                      <Button variant="outline" onClick={() => setDialog("replace")}>
                        <Repeat2 className="size-4" aria-hidden />
                        Give classes
                      </Button>
                    )}
                    {/* Never stopped by their classes: the question offers to give them to someone, or not. */}
                    <Button variant="outline" onClick={() => setDialog("leave")}>
                      <LogOut className="size-4" aria-hidden />
                      Has left
                    </Button>
                  </>
                )}
              </>
            ) : (
              <>
                {/* A teacher who left: their experience letter (docs/letters.md). */}
                {can("letters.view") && (
                  <Link to={`/letters?experience=${t.id}`} className={linkClass}>
                    <FilePen className="size-4" aria-hidden />
                    Experience letter
                  </Link>
                )}
                {!readOnly && mayChange && (
                  <Button onClick={() => setDialog("back")}>
                    <RotateCcw className="size-4" aria-hidden />
                    Bring back
                  </Button>
                )}
              </>
            )}
          </>
        }
      />

      <TeacherClassesBlock teacher={t} onAssign={() => navigate(`${base}/${t.id}/assign-class`)} canChange={mayChange} />

      <div className="grid items-start gap-6 md:grid-cols-2">
        <Block icon={UserRound} tone="primary" title="Personal" index={0} lead={<PersonPhotoField kind="teacher" id={t.id} name={t.name} canChange={mayEditFiles && t.isActive} locked={mayEditFiles && !t.isActive} />}>
          <Row label="Gender">{t.gender ?? <None />}</Row>
          <Row label="Date of birth">{t.dateOfBirth ? formatDay(t.dateOfBirth) : <None />}</Row>
          <Row label="Mobile">{t.mobile ? formatMobile(t.mobile) : <None />}</Row>
          <Row label="Email">{t.email ?? <None />}</Row>
          <Row label="Address">{addressText(t.address) || <None />}</Row>
        </Block>

        <Block icon={Briefcase} tone="navy" title="Job" index={1} lead={<ResumeField teacherId={t.id} canChange={mayEditFiles && t.isActive} locked={mayEditFiles && !t.isActive} />}>
          <Row label="Employee code">{t.employeeCode ?? <None />}</Row>
          <Row label="Designation">{t.designation ?? <None />}</Row>
          <Row label="Qualification">{t.qualification ?? <None />}</Row>
          <Row label="Experience">{t.experienceYears === null ? <None /> : `${t.experienceYears} year${t.experienceYears === 1 ? "" : "s"}`}</Row>
          <Row label="Joining date">{t.joiningDate ? formatDay(t.joiningDate) : <None />}</Row>
          <Row label="Employment">{employmentLabel(t.employmentType) ?? <None />}</Row>
        </Block>

        <Block icon={BookOpen} tone="success" title="Teaching" index={2}>
          <Row label="Can teach">{t.subjectIds.length === 0 ? <None /> : t.subjectIds.map((sid) => subjectNames.get(sid) ?? "A subject").join(", ")}</Row>
          <Row label="Given this year">{t.load.sections === 0 ? "Nothing yet" : `${t.load.sections} class${t.load.sections === 1 ? "" : "es"} · ${t.load.periodsAllotted} periods a week`}</Row>
          <Row label="Most periods a day">{t.maxPeriodsPerDay ?? <span className="font-normal text-foreground-muted">No limit</span>}</Row>
          <Row label="Most periods a week">{t.maxPeriodsPerWeek ?? <span className="font-normal text-foreground-muted">No limit</span>}</Row>
          <Row label="Does not come">
            {t.offDays.length === 0 ? (
              <span className="font-normal text-foreground-muted">Comes every day</span>
            ) : (
              <span className="flex flex-wrap justify-end gap-1">
                {t.offDays.map((d) => (
                  <Badge key={d}>{DAY_SHORT[d]}</Badge>
                ))}
              </span>
            )}
          </Row>
        </Block>

        {own.length > 0 && (
          <Block icon={ListPlus} tone="success" title="Your own fields" index={4}>
            {own.map((f) => (
              <Row key={f.key} label={f.label}>
                {ownAnswerText(f, t.custom?.[f.key]) ?? <None />}
              </Row>
            ))}
          </Block>
        )}

        <Block icon={KeyRound} tone="warning" title="Login" index={3}>
          {t.login && (
            <>
              {t.login.email && <Row label="Email">{t.login.email}</Row>}
              {t.login.username && (
                <Row label="Username">
                  <span className="font-mono">{t.login.username}</span>
                </Row>
              )}
            </>
          )}
          <Row label="Status">
            <LoginStatusBadge login={t.login} />
          </Row>
          {/* A teacher who has left gets nothing (their login is closed); they are brought back first. */}
          {!readOnly && mayChange && t.isActive && (
            <div className="flex flex-wrap gap-2 pt-3">
              <Button variant="outline" onClick={() => setDialog("login")}>
                <Send className="size-4" aria-hidden />
                {LOGIN_ACTION_LABELS[loginActionOf(t.login)]}
              </Button>
              {medium.isAdmin && canResetLogin(t.login) && (
                <Button variant="outline" onClick={() => setDialog("restart")}>
                  <RefreshCw className="size-4" aria-hidden />
                  {LOGIN_ACTION_LABELS.restart}
                </Button>
              )}
            </div>
          )}
        </Block>

        {medium.isAdmin && medium.mediums.length > 1 && <TeacherMediumsBlock teacher={t} readOnly={readOnly} index={5} />}
      </div>

      {dialog === "login" && (
        <GiveLoginDialog
          name={t.name}
          email={t.login?.email ?? t.email}
          action={loginActionOf(t.login)}
          locked={emailLocked(t.login)}
          send={async (email) => (await giveLogin({ id: t.id, email }).unwrap()).data.invite}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "restart" && (
        <GiveLoginDialog name={t.name} email={null} action="restart" send={async (email) => (await resetLogin({ id: t.id, email }).unwrap()).data.invite} onClose={() => setDialog(null)} />
      )}
      {dialog === "leave" && <LeaveTeacherModal teacher={t} onClose={() => setDialog(null)} />}
      {dialog === "back" && <BringBackTeacherModal teacher={t} onClose={() => setDialog(null)} />}
      {dialog === "replace" && <ReplaceTeacherDialog teacher={t} onClose={() => setDialog(null)} />}
    </div>
  );
}
