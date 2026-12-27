import { useState } from "react";
import { useNavigate } from "react-router";
import { Plus, Save } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { useMedium } from "../../hooks/useMedium";
import { useSchoolProfile } from "../../hooks/useSchoolProfile";
import { useSchoolProfileSave } from "../../hooks/useSchoolProfileSave";
import { useUpdateBranchMutation } from "../../redux/api/onboardingApi";
import type { BranchDetails, SchoolSteps } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { MAX_BRANCHES } from "../../utils/branches";
import { draftFrom } from "../../utils/schoolProfile";
import { BranchTabs } from "../onboarding/BranchTabs";
import { LogoField } from "../onboarding/LogoField";
import { AddressContactFields, SchoolProfileFields } from "../school/SchoolProfileForm";
import { ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";
import { LeaveGuard } from "../ui/LeaveGuard";

/** The open section of Settings, and its Edit, are in the address. */
const SETTINGS_PARAMS = ["tab", "edit"];

/** The school's own details and its first branch's address. With more than one branch, the first branch's name too. */
function SchoolForm({ steps, many }: { steps: SchoolSteps; many: boolean }) {
  const saved = draftFrom(steps);
  // What was typed; null while nothing was, so a fresh answer of the server shows through.
  const [typed, setTyped] = useState<typeof saved | null>(null);
  const draft = typed ?? saved;
  const changed = JSON.stringify(draft) !== JSON.stringify(saved);
  const { save, saving, error } = useSchoolProfileSave();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (await save(draft)) setTyped(null);
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <LeaveGuard when={changed} params={SETTINGS_PARAMS} />
      <ModalError message={error} />
      <SchoolProfileFields draft={draft} setDraft={setTyped} branchTitle={many} />
      <div className="flex justify-end">
        <Button type="submit" loading={saving} disabled={!changed}>
          {!saving && <Save className="size-4" aria-hidden />}
          Save changes
        </Button>
      </div>
    </form>
  );
}

/** Another branch's name, address, contact and UDISE+ code, saved on their own (its classes and everything else stay as they are). */
function BranchForm({ branch }: { branch: BranchDetails }) {
  const saved = { ...branch };
  const [typed, setTyped] = useState<BranchDetails | null>(null);
  const draft = typed ?? saved;
  const changed = JSON.stringify(draft) !== JSON.stringify(saved);
  const [update, { isLoading: saving }] = useUpdateBranchMutation();
  const { refreshMe } = useAuth();
  const { push } = useToast();
  const [error, setError] = useState<string | null>(null);
  const [boxErrors, setBoxErrors] = useState<Record<string, string>>({});

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setError(null);
    setBoxErrors({});
    if (!draft.state) {
      setError("Choose the state before saving.");
      return;
    }
    const { key, ...body } = draft;
    try {
      await update({ key, body }).unwrap();
      setTyped(null);
      // The branch's name and address are also in the top bar.
      await refreshMe().catch(() => undefined);
      push("success", "Branch details have been updated.");
    } catch (err) {
      const apiErr = getApiError(err);
      const details = Array.isArray(apiErr?.details) ? (apiErr.details as { path?: string; message?: string }[]) : [];
      setBoxErrors(Object.fromEntries(details.filter((d) => d.path && d.message).map((d) => [d.path as string, d.message as string])));
      setError(apiErr?.message ?? "Could not save the branch details. Please try again.");
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <LeaveGuard when={changed} params={SETTINGS_PARAMS} />
      <ModalError message={error} />
      <AddressContactFields draft={draft} setDraft={setTyped} idPrefix={`branch-${branch.key}`} withBranchName withUdise errors={boxErrors} />
      <div className="flex justify-end">
        <Button type="submit" loading={saving} disabled={!changed}>
          {!saving && <Save className="size-4" aria-hidden />}
          Save changes
        </Button>
      </div>
    </form>
  );
}

/**
 * Settings > School details > Edit Profile (the school's administrator, and whoever was given *school.settings*): the logo, which saves as soon as it is chosen, and the school's details. A school
 * with more than one branch has a tab per branch, each saved on its own (it opens on the branch chosen in the top bar). "Add a branch"
 * opens the page that adds one with its classes.
 */
export function SchoolDetailsTab() {
  const profile = useSchoolProfile(false, true);
  // Adding a branch is the school admin's alone.
  const isAdmin = useAuth().user?.role === "school_admin";
  const navigate = useNavigate();
  const { branch } = useMedium();
  // The tab that was pressed; until one is, that of the branch open in the top bar.
  const [tab, setTab] = useState<number | null>(null);
  if (!profile) return <Skeleton className="h-96 rounded-2xl" />;
  const others = profile.steps[2].branches ?? [];
  const many = others.length > 0;
  const names = [profile.steps[2].branchName ?? "", ...others.map((b) => b.branchName)];
  // The first branch is the school's own answers, so it is not among the others (-1 + 1 = 0).
  const open = Math.min(tab ?? others.findIndex((b) => b.key === branch?.key) + 1, others.length);
  const canAdd = isAdmin && others.length + 1 < MAX_BRANCHES;

  return (
    <Card className="space-y-6 p-5 sm:p-6">
      <LogoField logoUrl={profile.steps[1].logoUrl} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        {many ? <BranchTabs names={names} active={open} onChange={setTab} /> : <span />}
        {canAdd && (
          <Button type="button" variant="outline" onClick={() => navigate("/settings/branches/new")}>
            <Plus className="size-4" aria-hidden />
            Add a branch
          </Button>
        )}
      </div>
      <div key={open} role={many ? "tabpanel" : undefined} aria-labelledby={many ? `branch-tab-${open}` : undefined}>
        {open === 0 ? <SchoolForm steps={profile.steps} many={many} /> : <BranchForm branch={others[open - 1]} />}
      </div>
    </Card>
  );
}
