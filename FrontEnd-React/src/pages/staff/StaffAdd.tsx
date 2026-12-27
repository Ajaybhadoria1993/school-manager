import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { CircleCheck, ListChecks, UserPlus } from "lucide-react";
import { DEFAULT_STAFF_RULES } from "../../constants/staffFields";
import { useCan } from "../../hooks/useCan";
import { askedFields, ownAnswersOf, ownFieldId, ownProblems, refusedOwn, type OwnValues } from "../../utils/teacherOwn";
import { OwnFieldsCard } from "../../components/teachers/OwnFieldsCard";
import { ManageFieldsLink } from "../../components/students/export/ManageFieldsLink";
import { AskDialog } from "../../components/students/form/AskDialog";
import { useNewPhoto } from "../../hooks/useNewPhoto";
import { useCreateStaffMemberMutation, useGetLeaderOptionsQuery, useGetStaffSettingsQuery } from "../../redux/api/staffApi";
import { PhotoPicker } from "../../components/profile/PhotoPicker";
import type { StaffMember } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { accessToSend, emptyStaffForm, staffFieldId, staffKeyOfPath, staffProblems, toStaffInput, type StaffFormKey, type StaffFormValues, type StaffProblems } from "../../utils/staffMembers";
import { StaffForm } from "../../components/staff/StaffForm";
import { SidesPicker } from "../../components/people/SidesPicker";
import { useChosenSides } from "../../hooks/useChosenSides";
import { NotAddedNote } from "../../components/people/NotAddedNote";
import { FormActionBar } from "../../components/students/form/FormActionBar";
import { PersonBusCard } from "../../components/transport/PersonBusCard";
import { usePersonBus } from "../../hooks/usePersonBus";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { InviteSentCard } from "../../components/logins/InviteSentCard";
import { ModalError } from "../../components/ui/AppModal";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { useToast } from "../../components/ui/toast-context";
import { RoleAboveModal } from "../../components/staff/RoleAboveModal";
import { useRoleAbove } from "../../hooks/useRoleAbove";

const outlineLink =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-foreground shadow-sm transition-all duration-150 hover:border-[#cbd5e1] hover:bg-background focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";

const freshForm = (): StaffFormValues => emptyStaffForm();

/**
 * Staff > Add staff (`/staff/new`): a person who works for the school without teaching. Their details and a role, and **Give login access**
 * (2026-11-26): ticked, the email is needed; it becomes their login and gets an invitation to choose a password (the login is Pending until
 * then; the role decides what they see). The school makes no username or password. Nothing is sent until the button; a box that is wrong
 * says so under it, and what the server refuses (an email that is somebody's login) says so under its box too.
 */
export default function StaffAddPage() {
  const [create, { isLoading: sending }] = useCreateStaffMemberMutation();
  const { push } = useToast();
  const leaders = useGetLeaderOptionsQuery().data?.data;
  const [values, setValues] = useState<StaffFormValues>(freshForm);
  const [revealed, setRevealed] = useState<ReadonlySet<StaffFormKey>>(new Set());
  const [refused, setRefused] = useState<StaffProblems>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [added, setAdded] = useState<StaffMember | null>(null);
  // Optional: kept until the person is made, then saved for them.
  const photo = useNewPhoto();
  const [sides, setSides] = useState<string[]>([]);
  // A driver drives the bus: no School bus for them (2026-12-27, owner).
  const bus = usePersonBus("staff", undefined, values.role !== "driver");
  const [busShown, setBusShown] = useState(false);
  const chosen = useChosenSides(sides, values.giveLogin);
  const roleAbove = useRoleAbove(leaders, values.role);

  // What the school asks (Staff > Manage fields): the usual details and its own fields.
  const settings = useGetStaffSettingsQuery().data?.data;
  const rules = { ...DEFAULT_STAFF_RULES, ...settings?.fields };
  const own = askedFields(settings?.customFields);
  const [ownValues, setOwnValues] = useState<OwnValues>({});
  const [ownShown, setOwnShown] = useState(false);
  const [ownServer, setOwnServer] = useState<Record<string, string>>({});
  const ownErrors = { ...(ownShown ? ownProblems(own, ownValues) : {}), ...ownServer };
  // "Manage fields" at the top: leaving clears what was typed or chosen, so it is asked first.
  const can = useCan();
  const navigate = useNavigate();
  const [askFields, setAskFields] = useState(false);
  const typed = JSON.stringify(values) !== JSON.stringify(freshForm()) || Object.values(ownValues).some((v) => v !== "") || !!photo.preview;

  const problems = staffProblems(values, { rules });
  const errors: StaffProblems = { ...Object.fromEntries([...revealed].flatMap((k) => (problems[k] ? [[k, problems[k]]] : []))), ...refused };

  const change = <K extends StaffFormKey>(key: K, value: StaffFormValues[K]) => {
    setValues((now) => ({ ...now, [key]: value }));
    setRefused(({ [key]: _gone, ...rest }) => rest);
  };
  const reveal = (key: StaffFormKey) => setRevealed((now) => new Set([...now, key]));
  const focus = (key: StaffFormKey) => document.getElementById(staffFieldId(key))?.focus();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (sending) return;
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
    // A post above the admin's own is asked about before it is added.
    if (roleAbove.above) return roleAbove.setOpen(true);
    void send();
  }

  async function send(reason?: string) {
    roleAbove.setOpen(false);
    try {
      const made = (await create({ ...toStaffInput(values), ...accessToSend(values, leaders), ...(own.length > 0 ? { custom: ownAnswersOf(own, ownValues, "add") } : {}), ...chosen }).unwrap()).data;
      await photo.saveFor({ kind: "staff", id: made.id });
      // The person is made; a bus that is refused is said, and given again on their Change page.
      await bus.save(made.id).catch(() => push("error", `${made.name} is added, but the school bus was not saved. Give it on their Change page.`));
      await roleAbove.sendRequest(reason);
      setAdded(made);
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
        setFormError(error?.message ?? "Could not add the staff member. Please try again.");
      }
    }
  }

  function again() {
    setValues(freshForm());
    setRevealed(new Set());
    setRefused({});
    setFormError(null);
    setAdded(null);
    setSides([]);
    setOwnValues({});
    setOwnShown(false);
    setOwnServer({});
    photo.clear();
  }

  const crumbs = [{ label: "Staff", to: "/staff" }];

  if (added) {
    return (
      <div className="space-y-6">
        <StudentFormHeader title="Add staff" crumbs={crumbs} />
        <Card role="status" className="flex items-center gap-3 border-success-line bg-success-soft/40 px-5 py-4">
          <CircleCheck className="size-6 shrink-0 text-success" aria-hidden />
          <h2 className="text-section-heading">{added.name} is added</h2>
        </Card>
        {photo.problem && <ModalError message={photo.problem} />}
        {added.invite && <InviteSentCard invite={added.invite} />}
        <NotAddedNote items={added.notAdded} />
        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/staff" className={outlineLink}>
            Back to staff
          </Link>
          <Button type="button" onClick={again}>
            <UserPlus className="size-4" aria-hidden />
            Add another
          </Button>
        </div>
      </div>
    );
  }

  return (
    <>
    <form onSubmit={submit} noValidate className="space-y-6">
      <StudentFormHeader
        title="Add staff"
        crumbs={crumbs}
        actions={
          can("staff.settings") && (
            <ManageFieldsLink
              from="add"
              to="/staff/fields"
              tip="Choose what Add staff asks, and add fields of your own."
              guard={() => {
                if (!typed) return true;
                setAskFields(true);
                return false;
              }}
            />
          )
        }
      />
      {formError && <ModalError message={formError} />}
      <StaffForm
        values={values}
        errors={errors}
        onChange={change}
        onReveal={reveal}
        rules={rules}
        ownCard={
          own.length > 0 && (
            <OwnFieldsCard
              index={3}
              fields={own}
              values={ownValues}
              errors={ownErrors}
              onChange={(key, value) => {
                setOwnValues((now) => ({ ...now, [key]: value }));
                setOwnServer(({ [key]: _gone, ...rest }) => rest);
              }}
            />
          )
        }
        photo={<PhotoPicker label="Photo" optional name={values.name} photo={photo.preview} onPick={photo.pick} onRemove={photo.clear} />}
        afterLogin={<SidesPicker className="mt-4" value={sides} onChange={setSides} login={values.giveLogin} />}
      />
      {bus.allowed && <PersonBusCard bus={bus} index={6} showError={busShown} />}
      <FormActionBar>
        <span />
        <Button type="submit" size="lg" loading={sending}>
          {!sending && <UserPlus className="size-4" aria-hidden />}
          Add staff
        </Button>
      </FormActionBar>
      {roleAbove.open && roleAbove.above && (
        <RoleAboveModal adminPost={roleAbove.adminPost} role={roleAbove.above.label} waiting={roleAbove.waiting} onAdd={(reason) => void send(reason)} onClose={() => roleAbove.setOpen(false)} />
      )}
    </form>
    {/* Outside the form: a dialog's buttons must not submit it. */}
    {askFields && (
      <AskDialog title="Leave this form?" icon={ListChecks} confirmLabel="Go to Manage fields" onClose={() => setAskFields(false)} onConfirm={() => navigate("/staff/fields", { state: { from: "add" } })}>
        <p>Everything you typed is cleared, because the form starts again when you come back. Nothing has been saved yet.</p>
      </AskDialog>
    )}
    </>
  );
}
