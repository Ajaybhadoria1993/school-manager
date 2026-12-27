import { useState } from "react";
import { useNavigate } from "react-router";
import { BookOpen, Building2, Plus } from "lucide-react";
import { BoardsField, emptyBoard } from "../../components/onboarding/BoardsField";
import { OnboardSection } from "../../components/onboarding/OnboardSection";
import { PlanSections } from "../../components/onboarding/PlanSections";
import { BranchPlace } from "../../components/onboarding/steps";
import { Button } from "../../components/ui/Button";
import { Field } from "../../components/ui/Field";
import { Input } from "../../components/ui/Input";
import { PageBackNav } from "../../components/ui/PageBackNav";
import { Skeleton } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/toast-context";
import { OTHER_CHOICE, STATE_BOARD_CHOICE, boardLabel } from "../../constants/schoolOptions";
import { useAuth } from "../../hooks/useAuth";
import { useSchoolProfile } from "../../hooks/useSchoolProfile";
import { useGetCurrentAcademicYearQuery } from "../../redux/api/academicsApi";
import { useAddBranchMutation } from "../../redux/api/onboardingApi";
import type { BoardDraft, BranchDetails, MediumPlanDraft } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { MAX_BRANCHES, SHARED_WITH_FIRST, defaultBranchName, emptyBranch, placeErrors } from "../../utils/branches";
import { boardToApi, planErrors } from "../../utils/mediumPlans";
import { showFirstProblem } from "../../utils/showFirstProblem";
import { LeaveGuard } from "../../components/ui/LeaveGuard";

type Errors = Record<string, string>;

/** What is wrong with the new branch, by the name of the box (the same names the server uses: "branch.city", "boards.0.mediums"). */
function problems(mainName: string, needsMainName: boolean, taken: string[], position: number, branch: BranchDetails, boards: BoardDraft[]): Errors {
  const next: Errors = { ...placeErrors(branch, "branch.") };
  // Both names are optional; an empty one counts as what the branch will be called.
  const main = mainName.trim();
  const typed = branch.branchName.trim();
  const name = (typed || defaultBranchName(position)).toLowerCase();
  if (needsMainName && main && main.length < 2) next.mainBranchName = "Enter at least 2 letters.";
  const others = needsMainName ? [...taken, main || defaultBranchName(0)] : taken;
  if (typed && typed.length < 2) next["branch.branchName"] = "Enter at least 2 letters.";
  else if (others.some((n) => n.trim().toLowerCase() === name)) next["branch.branchName"] = "Another branch has this name.";
  boards.forEach((entry, i) => {
    if (!entry.board) next[`boards.${i}.board`] = "Choose the board.";
    if (entry.board === STATE_BOARD_CHOICE && !entry.stateBoard) next[`boards.${i}.stateBoard`] = "Choose the state board.";
    if (entry.board === OTHER_CHOICE && entry.otherBoard.trim().length < 2) next[`boards.${i}.otherBoard`] = "Enter the name of the board.";
    if (entry.mediums.length === 0) next[`boards.${i}.mediums`] = "Choose at least one medium.";
    entry.plans.forEach((plan, p) => Object.assign(next, planErrors(plan, `boards.${i}.plans.${p}`)));
  });
  return next;
}

/**
 * Settings > School details > Edit Profile > Add a branch: the same school at another address. Its name, address, contact and UDISE+ code (the phone,
 * website, state, division, district and city begin as the first branch's); its boards and
 * mediums; and each medium's classes, sections, seats and timing. Saving builds it at once, in the year the school is running, and it
 * appears in the top bar's Branch switch. The first time, the branch the school already has is given a name too.
 */
export default function AddBranch() {
  const profile = useSchoolProfile();
  const { data: yearData } = useGetCurrentAcademicYearQuery();
  const [add, { isLoading: saving }] = useAddBranchMutation();
  const { refreshMe } = useAuth();
  const { push } = useToast();
  const navigate = useNavigate();
  const [mainName, setMainName] = useState("");
  // What was typed. The rest starts as the first branch has it (the same school, usually the same city), as in onboarding.
  const [typed, setTyped] = useState<Partial<BranchDetails>>({});
  const [boards, setBoards] = useState<BoardDraft[]>(() => [emptyBoard()]);
  const [firstBoards] = useState(() => JSON.stringify(boards));
  const [errors, setErrors] = useState<Errors>({});

  const back = <PageBackNav crumbs={[{ label: "Settings", to: "/settings?tab=school&edit=1" }, { label: "Add a branch" }]} />;
  if (!profile) return <div className="space-y-6">{back}<Skeleton className="h-96 rounded-2xl" /></div>;

  const others = profile.steps[2].branches ?? [];
  const firstName = profile.steps[2].branchName ?? "";
  const needsMainName = !firstName;
  const taken = [firstName, ...others.map((b) => b.branchName)].filter(Boolean);
  const full = others.length + 1 >= MAX_BRANCHES;
  // The new branch comes after the ones the school has.
  const position = others.length + 1;
  const yearName = yearData?.data.year?.name ?? "";
  const first = profile.steps[2];
  const branch: BranchDetails = { ...emptyBranch(), ...Object.fromEntries(SHARED_WITH_FIRST.map((field) => [field, first[field] ?? ""])), ...typed };
  // Every branch has the school's own email.
  const place = { ...branch, schoolEmail: first.schoolEmail };

  const clear = (prefix: string) => setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== prefix && !k.startsWith(`${prefix}.`))));
  const updatePlan = (b: number, p: number, next: MediumPlanDraft) => {
    setBoards(boards.map((entry, i) => (i === b ? { ...entry, plans: entry.plans.map((plan, j) => (j === p ? next : plan)) } : entry)));
    clear(`boards.${b}.plans.${p}`);
  };
  const plans = boards.flatMap((entry, b) => entry.plans.map((plan, p) => ({ entry, plan, b, p })));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const found = problems(mainName, needsMainName, taken, position, place, boards);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      showFirstProblem();
      return;
    }
    const { key: _key, ...details } = place;
    try {
      await add({ ...(needsMainName && mainName.trim() ? { mainBranchName: mainName.trim() } : {}), branch: details, boards: boards.map(boardToApi) }).unwrap();
      // The new branch is in the top bar's Branch switch.
      await refreshMe().catch(() => undefined);
      push("success", `${branch.branchName.trim() || defaultBranchName(position)} is added. Open it from Branch in the top bar.`);
      navigate("/settings?tab=school&edit=1");
    } catch (err) {
      const apiErr = getApiError(err);
      const details = Array.isArray(apiErr?.details) ? (apiErr.details as { path?: string; message?: string }[]) : [];
      const byBox = Object.fromEntries(details.filter((d) => d.path && d.message).map((d) => [d.path as string, d.message as string]));
      setErrors(Object.keys(byBox).length > 0 ? byBox : { _form: apiErr?.message ?? "Could not add the branch. Please try again." });
      showFirstProblem();
    }
  }

  if (full) {
    return (
      <div className="space-y-6">
        {back}
        <p className="rounded-2xl border border-dashed border-border bg-surface p-5 text-center text-sm text-foreground-muted">
          Your school has {MAX_BRANCHES} branches, the most it can have.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <LeaveGuard when={mainName.trim() !== "" || Object.keys(typed).length > 0 || JSON.stringify(boards) !== firstBoards}>
        <p>The branch is not added yet. If you leave now, everything you typed is lost.</p>
      </LeaveGuard>
      {back}
      {needsMainName && (
        <OnboardSection icon={Building2} title="The branch you have now">
          <Field id="mainBranchName" label="Its name" optional error={errors.mainBranchName} hint="The branch at your school's address now. For example Vijay Nagar. Left empty, it is called Branch 1.">
            <Input id="mainBranchName" icon={Building2} value={mainName} onChange={(e) => { setMainName(e.target.value); clear("mainBranchName"); }} maxLength={80} placeholder={defaultBranchName(0)} aria-invalid={!!errors.mainBranchName} />
          </Field>
        </OnboardSection>
      )}

      <BranchPlace
        prefix="branch."
        position={position}
        values={place}
        errors={errors}
        many
        onChange={(field, value) => {
          setTyped({ ...typed, [field]: value });
          clear(`branch.${field}`);
        }}
        onPatch={(patch) => {
          setTyped((t) => ({ ...t, ...patch }));
          Object.keys(patch).forEach((field) => clear(`branch.${field}`));
        }}
      />

      <OnboardSection icon={BookOpen} title="Board and medium">
        <BoardsField
          value={boards}
          onChange={(next) => {
            setBoards(next);
            clear("boards");
          }}
          errors={errors}
        />
      </OnboardSection>

      {plans.map(({ entry, plan, b, p }) => (
        <PlanSections
          key={`${b}.${plan.medium}`}
          title={`${entry.board ? `${boardLabel(entry)} · ` : ""}${plan.medium} Medium`}
          plan={plan}
          prefix={`boards.${b}.plans.${p}`}
          errors={errors}
          yearName={yearName}
          showTitle
          onChange={(next) => updatePlan(b, p, next)}
        />
      ))}

      {errors._form && (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          {errors._form}
        </p>
      )}
      <div className="flex justify-end">
        <Button type="submit" loading={saving}>
          {!saving && <Plus className="size-4" aria-hidden />}
          Add branch
        </Button>
      </div>
    </form>
  );
}
