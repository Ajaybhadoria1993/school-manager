import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Save, UserMinus } from "lucide-react";
import { useGetLeaderOptionsQuery, useGetStaffMemberQuery, useGetStaffSettingsQuery, useUpdateStaffMemberMutation } from "../../redux/api/staffApi";
import type { StaffMember } from "../../types";
import { DEFAULT_STAFF_RULES } from "../../constants/staffFields";
import { askedFields, ownAnswersOf, ownFieldId, ownProblems, ownValuesOf, refusedOwn, type OwnValues } from "../../utils/teacherOwn";
import { OwnFieldsCard } from "../../components/teachers/OwnFieldsCard";
import { getApiError } from "../../utils/apiErrors";
import { emailLocked } from "../../utils/loginAccess";
import { accessToSend, formFromStaff, staffFieldId, staffKeyOfPath, staffProblems, toStaffInput, type StaffFormKey, type StaffFormValues, type StaffProblems } from "../../utils/staffMembers";
import { StaffForm } from "../../components/staff/StaffForm";
import { StaffMediumsBlock } from "../../components/people/StaffMediumsBlock";
import { PersonPhotoField } from "../../components/profile/PersonPhotoField";
import { FormActionBar } from "../../components/students/form/FormActionBar";
import { PersonBusCard } from "../../components/transport/PersonBusCard";
import { usePersonBus } from "../../hooks/usePersonBus";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { ModalError } from "../../components/ui/AppModal";
import { Button } from "../../components/ui/Button";
import { ConfirmModal } from "../../components/classes/ConfirmModal";
import { Badge } from "../../components/ui/Badge";
import { Card } from "../../components/ui/Card";
import { Skeleton } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/toast-context";
import { RoleAboveModal } from "../../components/staff/RoleAboveModal";
import { useRoleAbove } from "../../hooks/useRoleAbove";
import { useAuth } from "../../hooks/useAuth";
import { useStaffSwitch } from "../../components/staff/useStaffSwitch";
import { canOnSchool } from "../../utils/permissions";
import { LeaveGuard } from "../../components/ui/LeaveGuard";

const outlineLink =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-foreground shadow-sm transition-all duration-150 hover:border-[#cbd5e1] hover:bg-background focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";

/**
 * Staff > a person > Change (`/staff/:id/edit`): the boxes of Add staff on one page with one Save, without the Login (the username and the
 * password are changed from the Staff list). The email is only a contact: it can be changed or emptied. A new role applies at the
 * person's next sign-in (their sessions end now). *Also a teacher* can be switched on (they become a teacher at once); switching it off
 * for a person who teaches here is the main admin's alone and is asked first (2026-12-20), for others it is locked on. Making them inactive or active, a new password,
 * a new username are on the Staff list; Make inactive / Make active are on this page (2026-12-09, owner: a person is never removed, so there is no Remove).
 */
export default function StaffEditPage() {
  const { id = "" } = useParams();
  const res = useGetStaffMemberQuery(id);
  const member = res.data?.data;
  if (res.isLoading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <Skeleton className="h-14 rounded-2xl" />
        <Skeleton className="h-56 rounded-2xl" />
        <Skeleton className="h-56 rounded-2xl" />
      </div>
    );
  }
  if (!member) {
    return (
      <div className="space-y-6">
        <StudentFormHeader title="Change staff" crumbs={[{ label: "Staff", to: "/staff" }]} />
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the staff member."}</p>
          <Link to="/staff" className={outlineLink}>
            All staff
          </Link>
        </Card>
      </div>
    );
  }
  return (
    <div className="space-y-6">
      <EditForm member={member} />
      <StaffMediumsBlock member={member} />
    </div>
  );
}

function EditForm({ member }: { member: StaffMember }) {
  const navigate = useNavigate();
  const { push } = useToast();
  const [update, { isLoading: saving }] = useUpdateStaffMemberMutation();
  const leaders = useGetLeaderOptionsQuery().data?.data;
  const switching = useStaffSwitch(member);
  const [asking, setAsking] = useState<"stop" | null>(null);
  const initial = useMemo(() => formFromStaff(member), [member]);
  const [values, setValues] = useState<StaffFormValues>(initial);
  const [revealed, setRevealed] = useState<ReadonlySet<StaffFormKey>>(new Set());
  const [refused, setRefused] = useState<StaffProblems>({});
  const [formError, setFormError] = useState<string | null>(null);

  // What the school asks (Staff > Manage fields).
  const settings = useGetStaffSettingsQuery().data?.data;
  const rules = { ...DEFAULT_STAFF_RULES, ...settings?.fields };
  const own = askedFields(settings?.customFields);
  // Only what was typed here is kept: the rest is what is saved (the settings may arrive after the page).
  const [ownEdits, setOwnEdits] = useState<OwnValues>({});
  const [ownShown, setOwnShown] = useState(false);
  const [ownServer, setOwnServer] = useState<Record<string, string>>({});
  const ownSaved = ownValuesOf(own, member.custom);
  const ownValues = { ...ownSaved, ...ownEdits };
  const ownChanged = own.some((f) => ownValues[f.key] !== ownSaved[f.key]);
  const ownErrors = { ...(ownShown ? ownProblems(own, ownValues) : {}), ...ownServer };

  const problems = staffProblems(values, { editing: true, rules });
  const errors: StaffProblems = { ...Object.fromEntries([...revealed].flatMap((k) => (problems[k] ? [[k, problems[k]]] : []))), ...refused };
  // A driver drives the bus: no School bus for them, and one they had goes on Save (2026-12-27, owner).
  const bus = usePersonBus("staff", member.id, values.role !== "driver");
  const [busShown, setBusShown] = useState(false);
  // Teaching on or off: the main admin and whoever was given the box (2026-12-20).
  const { user } = useAuth();
  const mayTeach = canOnSchool(user, "staff.teaching");
  const roleAbove = useRoleAbove(leaders, values.role === member.role ? "" : values.role);
  const formChanged = JSON.stringify(values) !== JSON.stringify(initial);
  const changed = formChanged || ownChanged || bus.changed;

  const change = <K extends StaffFormKey>(key: K, value: StaffFormValues[K]) => {
    setValues((now) => ({ ...now, [key]: value }));
    setRefused(({ [key]: _gone, ...rest }) => rest);
  };
  const focus = (key: StaffFormKey) => document.getElementById(staffFieldId(key))?.focus();

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setFormError(null);
    const wrong = Object.keys(problems) as StaffFormKey[];
    const ownWrong = Object.keys(ownProblems(own, ownValues));
    if (wrong.length > 0 || ownWrong.length > 0) {
      setRevealed((now) => new Set([...now, ...wrong]));
      setOwnShown(true);
      setFormError("Some boxes need a change: see the messages in red.");
      if (wrong.length > 0) focus(wrong[0]);
      else document.getElementById(ownFieldId(ownWrong[0]))?.focus();
      return;
    }
    if (bus.missing) {
      setBusShown(true);
      setFormError("Choose the school bus route, or switch the bus off.");
      return;
    }
    if (member.isTeacher && !values.alsoTeacher) return setAsking("stop");
    proceed();
  }

  /** After the questions about the teaching: the question about a post above the admin's own, then the save. */
  function proceed() {
    if (roleAbove.above) return roleAbove.setOpen(true);
    void send();
  }

  async function send(reason?: string) {
    roleAbove.setOpen(false);
    try {
      if (formChanged || ownChanged) {
        const answers = own.length > 0 ? { custom: ownAnswersOf(own, ownValues, "change") } : {};
        await update({ id: member.id, ...toStaffInput(values, { editing: true }), ...accessToSend(values, leaders, member), ...answers }).unwrap();
      }
      await bus.save(member.id);
      await roleAbove.sendRequest(reason);
      push("success", `${values.name.trim()} is saved`);
      navigate(`/staff/${member.id}`);
    } catch (err) {
      const error = getApiError(err);
      const found: StaffProblems = {};
      for (const row of Array.isArray(error?.details) ? (error.details as { path?: unknown; message?: unknown }[]) : []) {
        const key = typeof row.path === "string" ? staffKeyOfPath(row.path) : null;
        if (key && typeof row.message === "string" && found[key] === undefined) found[key] = row.message;
      }
      const ownRefused = refusedOwn(error?.details);
      if (Object.keys(found).length > 0 || Object.keys(ownRefused).length > 0) {
        setRefused(found);
        setOwnServer(ownRefused);
        setFormError("Some boxes need a change: see the messages in red.");
        if (Object.keys(found).length > 0) focus(Object.keys(found)[0] as StaffFormKey);
      } else {
        setFormError(error?.message ?? "Could not save. Please try again.");
      }
    }
  }

  return (
    <>
    <LeaveGuard when={changed} />
    <form onSubmit={save} noValidate className="space-y-6">
      <StudentFormHeader
        title="Change staff"
        subtitle={member.postNumber ? `${member.name} · ${member.roleLabel} ${member.postNumber.n} of ${member.postNumber.of}` : member.name}
        crumbs={[{ label: "Staff", to: "/staff" }]}
        actions={
          <>
            {member.status === "inactive" && <Badge tone="neutral">Inactive</Badge>}
            {switching.button}
          </>
        }
      />
      {formError && <ModalError message={formError} />}
      <StaffForm
        values={values}
        errors={errors}
        onChange={change}
        onReveal={(key) => setRevealed((now) => new Set([...now, key]))}
        editing
        teachingLocked={!mayTeach && (member.isTeacher || !member.alsoTeacher)}
        saved={member}
        rules={rules}
        ownCard={
          own.length > 0 && (
            <OwnFieldsCard
              index={3}
              fields={own}
              values={ownValues}
              errors={ownErrors}
              onChange={(key, value) => {
                setOwnEdits((now) => ({ ...now, [key]: value }));
                setOwnServer(({ [key]: _gone, ...rest }) => rest);
              }}
            />
          )
        }
        lockedEmail={emailLocked(member.login) && !!member.email}
        photo={<PersonPhotoField kind="staff" id={member.id} name={member.name} canChange label="Photo" />}
      />
      {bus.allowed && <PersonBusCard bus={bus} index={6} showError={busShown} />}
      <FormActionBar>
        <span />
        <Button type="submit" size="lg" loading={saving} disabled={!changed}>
          {!saving && <Save className="size-4" aria-hidden />}
          Save changes
        </Button>
      </FormActionBar>
    </form>
      {asking === "stop" && (
        <ConfirmModal
          title={`Stop ${member.name} teaching?`}
          confirmLabel="Stop teaching"
          icon={UserMinus}
          onClose={() => setAsking(null)}
          onConfirm={async () => {
            setAsking(null);
            proceed();
          }}
        >
          <p>Their classes and timetable periods are left without a teacher. They stay on the staff list.</p>
        </ConfirmModal>
      )}
      {roleAbove.open && roleAbove.above && (
        <RoleAboveModal editing adminPost={roleAbove.adminPost} role={roleAbove.above.label} waiting={roleAbove.waiting} onAdd={(reason) => void send(reason)} onClose={() => roleAbove.setOpen(false)} />
      )}
      {switching.modals}
    </>
  );
}
