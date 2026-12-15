import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Power, RotateCcw, Save } from "lucide-react";
import { useGetLeaderOptionsQuery, useGetStaffMemberQuery, useUpdateStaffMemberMutation } from "../../redux/api/staffApi";
import type { StaffMember } from "../../types";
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
import { useResultModal } from "../../components/ui/ResultModal";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { Skeleton } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/toast-context";

const outlineLink =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-foreground shadow-sm transition-all duration-150 hover:border-[#cbd5e1] hover:bg-background focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";

/**
 * Staff > a person > Change (`/staff/:id/edit`): the boxes of Add staff on one page with one Save, without the Login (the username and the
 * password are changed from the Staff list). The email is only a contact: it can be changed or emptied. A new role applies at the
 * person's next sign-in (their sessions end now). *Also a teacher* can be switched on (they become a teacher at once); a person who
 * teaches here already has it locked on (they stop as a teacher on the Teacher page). Making them inactive or active, a new password,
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
  const readOnly = useReadOnlyYear();
  const { push } = useToast();
  const [update, { isLoading: saving }] = useUpdateStaffMemberMutation();
  const leaders = useGetLeaderOptionsQuery().data?.data;
  const result = useResultModal();
  const [asking, setAsking] = useState<"off" | "on" | null>(null);
  const initial = useMemo(() => formFromStaff(member), [member]);
  const [values, setValues] = useState<StaffFormValues>(initial);
  const [revealed, setRevealed] = useState<ReadonlySet<StaffFormKey>>(new Set());
  const [refused, setRefused] = useState<StaffProblems>({});
  const [formError, setFormError] = useState<string | null>(null);

  const problems = staffProblems(values, { editing: true });
  const errors: StaffProblems = { ...Object.fromEntries([...revealed].flatMap((k) => (problems[k] ? [[k, problems[k]]] : []))), ...refused };
  const bus = usePersonBus("staff", member.id);
  const [busShown, setBusShown] = useState(false);
  const formChanged = JSON.stringify(values) !== JSON.stringify(initial);
  const changed = formChanged || bus.changed;

  const change = <K extends StaffFormKey>(key: K, value: StaffFormValues[K]) => {
    setValues((now) => ({ ...now, [key]: value }));
    setRefused(({ [key]: _gone, ...rest }) => rest);
  };
  const focus = (key: StaffFormKey) => document.getElementById(staffFieldId(key))?.focus();

  /** Makes the person inactive (a login closes) or active again; they stay on this page, which shows the new state. */
  async function turn(on: boolean) {
    try {
      await update({ id: member.id, isActive: on }).unwrap();
      const said = on ? (member.login ? "They can sign in again." : "They are on the staff list again.") : member.login ? "Their login is closed: they cannot sign in until they are made active again." : "They stay on the list as inactive.";
      result.done(on ? `${member.name} is active again` : `${member.name} is inactive`, said);
    } catch (err) {
      result.failed(on ? "Not made active" : "Not made inactive", getApiError(err)?.message ?? "Could not save. Please try again.");
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setFormError(null);
    const wrong = Object.keys(problems) as StaffFormKey[];
    if (wrong.length > 0) {
      setRevealed((now) => new Set([...now, ...wrong]));
      setFormError("Some boxes need a change: see the messages in red.");
      focus(wrong[0]);
      return;
    }
    if (bus.missing) {
      setBusShown(true);
      setFormError("Choose the school bus route, or switch the bus off.");
      return;
    }
    try {
      if (formChanged) await update({ id: member.id, ...toStaffInput(values, { editing: true }), ...accessToSend(values, leaders, member) }).unwrap();
      await bus.save(member.id);
      push("success", `${values.name.trim()} is saved`);
      navigate("/staff");
    } catch (err) {
      const error = getApiError(err);
      const found: StaffProblems = {};
      for (const row of Array.isArray(error?.details) ? (error.details as { path?: unknown; message?: unknown }[]) : []) {
        const key = typeof row.path === "string" ? staffKeyOfPath(row.path) : null;
        if (key && typeof row.message === "string" && found[key] === undefined) found[key] = row.message;
      }
      if (Object.keys(found).length > 0) {
        setRefused(found);
        setFormError("Some boxes need a change: see the messages in red.");
        focus(Object.keys(found)[0] as StaffFormKey);
      } else {
        setFormError(error?.message ?? "Could not save. Please try again.");
      }
    }
  }

  return (
    <>
    <form onSubmit={save} noValidate className="space-y-6">
      <StudentFormHeader
        title="Change staff"
        subtitle={member.name}
        crumbs={[{ label: "Staff", to: "/staff" }]}
        actions={
          <>
            {member.status === "inactive" && <Badge tone="neutral">Inactive</Badge>}
            {!readOnly &&
              (member.status === "inactive" ? (
                <Button type="button" variant="outline" aria-label={`Make ${member.name} active`} onClick={() => setAsking("on")}>
                  <RotateCcw className="size-4" aria-hidden />
                  Make active
                </Button>
              ) : (
                <Button type="button" variant="outline" aria-label={`Make ${member.name} inactive`} onClick={() => setAsking("off")}>
                  <Power className="size-4" aria-hidden />
                  Make inactive
                </Button>
              ))}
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
        teachingLocked={member.isTeacher}
        saved={member}
        lockedEmail={emailLocked(member.login) && !!member.email}
        photo={<PersonPhotoField kind="staff" id={member.id} name={member.name} canChange label="Photo" />}
      />
      <PersonBusCard bus={bus} index={6} showError={busShown} />
      <FormActionBar>
        <span />
        <Button type="submit" size="lg" loading={saving} disabled={!changed}>
          {!saving && <Save className="size-4" aria-hidden />}
          Save changes
        </Button>
      </FormActionBar>
    </form>
      {asking === "on" && (
        <ConfirmModal
          title={`Make ${member.name} active?`}
          confirmLabel="Make active"
          icon={RotateCcw}
          tone="primary"
          tick={`Yes, make ${member.name} active`}
          onClose={() => setAsking(null)}
          onConfirm={async () => {
            setAsking(null);
            await turn(true);
          }}
        >
          <p>
            {member.login ? "They are on the staff again and can sign in again." : "They are on the staff list again."}
            {member.isTeacher ? " Classes they had before are not given back by themselves." : ""}
          </p>
        </ConfirmModal>
      )}
      {asking === "off" && (
        <ConfirmModal
          title={`Make ${member.name} inactive?`}
          confirmLabel="Make inactive"
          onClose={() => setAsking(null)}
          onConfirm={async () => {
            setAsking(null);
            await turn(false);
          }}
        >
          <p>{member.login ? "Their login is closed at once: they cannot sign in until you make them active again. Nothing they did is lost." : "They stay on the list as inactive. Nothing they did is lost."}</p>
        </ConfirmModal>
      )}
      {result.modal}
    </>
  );
}
