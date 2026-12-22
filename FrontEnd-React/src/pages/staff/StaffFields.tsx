import { useEffect, useState } from "react";
import { useBlocker, useLocation, useNavigate } from "react-router";
import { CircleCheck, RotateCcw, Save } from "lucide-react";
import { STAFF_DETAILS, STAFF_WORDS, staffFieldNamed } from "../../constants/staffFields";
import type { CustomFieldDef } from "../../constants/studentFields";
import { useGetStaffSettingsQuery, useUpdateStaffSettingsMutation } from "../../redux/api/staffApi";
import type { UpdateStaffSettingsInput } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";
import { addStaffCustom, defaultStaffDraft, editStaffCustom, removeStaffCustom, sameStaffDraft, staffDraftOf, type StaffFieldsDraft } from "../../utils/staffFields";
import { ConfirmModal } from "../../components/classes/ConfirmModal";
import { StaffFormCard } from "../../components/staff/StaffFormCard";
import { CustomFieldDialog } from "../../components/students/export/CustomFieldDialog";
import { AskDialog } from "../../components/students/form/AskDialog";
import { FormActionBar } from "../../components/students/form/FormActionBar";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { ModalError } from "../../components/ui/AppModal";
import { Button } from "../../components/ui/Button";
import { Skeleton } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/toast-context";

/**
 * Staff > Manage fields (`/staff/fields`): the school's fields for its staff, the way Teacher > Manage fields works, without an Excel (staff
 * are not uploaded from a file). Every usual detail **Asked** and **Mandatory**, and the school's own fields. One Save sends what changed and
 * goes to the Staff list; leaving with changes not saved asks first.
 */
export default function StaffFieldsPage() {
  const { push } = useToast();
  const settings = useGetStaffSettingsQuery().data?.data;
  const [save, { isLoading: saving }] = useUpdateStaffSettingsMutation();
  // The changes not saved yet; null: what is saved.
  const [edited, setEdited] = useState<StaffFieldsDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The window: a field being changed, or a new one (`editing` null).
  const [dialog, setDialog] = useState<{ editing: CustomFieldDef | null } | null>(null);
  const [asking, setAsking] = useState(false);
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const navigate = useNavigate();
  const fromAdd = (useLocation().state as { from?: string } | null)?.from === "add";
  const crumbs = [{ label: "Staff", to: "/staff" }, ...(fromAdd ? [{ label: "Add staff", to: "/staff/new" }] : [])];

  const base = settings ? staffDraftOf(settings) : null;
  const draft = edited ?? base;
  const dirty = !!draft && !!base && !sameStaffDraft(draft, base);
  const isDefault = !!draft && sameStaffDraft(draft, defaultStaffDraft(draft.custom));

  const change = (next: StaffFieldsDraft) => {
    setEdited(next);
    setError(null);
  };

  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  // After the blocker has heard that nothing is left to save (the effects above), so it does not ask.
  useEffect(() => {
    if (saved) navigate("/staff", { replace: true });
  }, [saved, navigate]);

  async function saveDraft() {
    if (!draft || !settings) return;
    const rules = STAFF_DETAILS.map((d) => d.key).filter((k) => draft.rules[k] !== settings.fields[k]);
    const body: UpdateStaffSettingsInput = {
      ...(rules.length > 0 ? { fields: Object.fromEntries(rules.map((k) => [k, draft.rules[k]])) } : {}),
      ...(JSON.stringify(draft.custom) !== JSON.stringify(settings.customFields) ? { customFields: draft.custom } : {}),
    };
    setError(null);
    try {
      await save(body).unwrap();
      setEdited(null);
      setSaved(true);
      push("success", "Saved: Add staff follows it from now on");
    } catch (err) {
      const apiError = getApiError(err);
      const first = (apiError?.details as { message?: string }[] | undefined)?.[0]?.message;
      setError(first ? `${apiError?.message}: ${first}` : (apiError?.message ?? "Could not save. Please try again."));
    }
  }

  return (
    <>
      <div className="space-y-5">
        <StudentFormHeader title="Manage fields" subtitle="Which details Add staff asks, and which are mandatory" crumbs={crumbs} current="Manage fields" />

        <ModalError message={error} />

        {draft ? (
          <StaffFormCard draft={draft} onChange={change} onAdd={() => setDialog({ editing: null })} onEdit={(field) => setDialog({ editing: field })} open={open} onOpenChange={setOpen} />
        ) : (
          <div aria-busy="true">
            <Skeleton className="h-96 rounded-2xl" />
          </div>
        )}

        <FormActionBar>
          <p className={cn("flex items-center gap-1.5 text-sm", dirty ? "font-semibold text-warning" : "text-foreground-muted")}>
            {dirty ? (
              <>
                <span className="sm:hidden">Not saved</span>
                <span className="hidden sm:inline">Changes not saved yet</span>
              </>
            ) : (
              <>
                <CircleCheck className="size-4 text-success" aria-hidden />
                All saved
              </>
            )}
          </p>
          <div className="flex items-center gap-2">
            {draft && !isDefault && (
              <Button variant="ghost" aria-label="Back to the default" className="whitespace-nowrap px-3 sm:px-4" disabled={saving} onClick={() => setAsking(true)}>
                <RotateCcw className="size-4" aria-hidden />
                <span className="sm:hidden">Default</span>
                <span className="hidden sm:inline">Back to the default</span>
              </Button>
            )}
            <Button size="lg" loading={saving} disabled={!dirty || saving} onClick={() => void saveDraft()}>
              {!saving && <Save className="size-4" aria-hidden />}
              Save
            </Button>
          </div>
        </FormActionBar>
      </div>

      {dialog && draft && (
        <CustomFieldDialog
          field={dialog.editing}
          others={draft.custom.filter((f) => f.key !== dialog.editing?.key)}
          words={STAFF_WORDS}
          reserved={staffFieldNamed}
          onSave={(field) => {
            change(dialog.editing ? editStaffCustom(draft, field) : addStaffCustom(draft, field));
            setDialog(null);
            setOpen(true);
          }}
          onDelete={
            dialog.editing
              ? () => {
                  change(removeStaffCustom(draft, dialog.editing!.key));
                  setDialog(null);
                }
              : undefined
          }
          onClose={() => setDialog(null)}
        />
      )}
      {asking && draft && (
        <AskDialog title="Back to the default?" icon={RotateCcw} confirmLabel="Use the default" onClose={() => setAsking(false)} onConfirm={() => change(defaultStaffDraft(draft.custom))}>
          <p>Every detail goes back to optional, as a new school starts. Your own fields stay, switched off. Nothing is saved until you press Save.</p>
        </AskDialog>
      )}
      {blocker.state === "blocked" && (
        <ConfirmModal title="Leave without saving?" confirmLabel="Leave without saving" onClose={() => blocker.reset()} onConfirm={async () => blocker.proceed()}>
          <p>You have changed your staff fields and not saved them. If you leave now, the changes are lost.</p>
        </ConfirmModal>
      )}
    </>
  );
}
