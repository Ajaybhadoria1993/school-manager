import { useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Building,
  Building2,
  CalendarDays,
  Globe,
  Hash,
  Landmark,
  Mail,
  Map,
  MapPin,
  MapPinned,
  Phone,
  School,
  Smartphone,
  UserRound,
  Users,
} from "lucide-react";
import { Button } from "../ui/Button";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { DESIGNATIONS, OTHER_CHOICE, SCHOOL_TYPES, STATES, STATE_BOARD_CHOICE, boardLabel } from "../../constants/schoolOptions";
import { checkAcademicYear } from "../../utils/academicYear";
import { boardFromApi, boardToApi, planErrors } from "../../utils/mediumPlans";
import { isIndianMobile } from "../../utils/validators";
import { SHARED_WITH_FIRST, branchBoardsDrafts, branchBoardsToApi, branchNameErrors, defaultBranchName, emptyBranch, firstBranchWithProblem, placeErrors, problemsByBranch, type PlaceValues } from "../../utils/branches";
import type { BoardDraft, BranchBoardsDraft, BranchDetails, MediumPlanDraft, SchoolSteps } from "../../types";
import type { LocationValues } from "../../types/location";
import { SchoolLocation } from "../location/SchoolLocation";
import { PAGE_GRID, SIDE_GRID } from "../students/form/formGrid";
import { AcademicYearFields } from "./AcademicYearFields";
import { BoardsField, emptyBoard } from "./BoardsField";
import { BRANCH_COUNTS, BranchTabs } from "./BranchTabs";
import { LogoField } from "./LogoField";
import { MyPhotoField } from "../profile/MyPhotoField";
import { OnboardSection } from "./OnboardSection";
import { PlanSections } from "./PlanSections";
import { useHeaderSlots } from "./stage";
import { useFormValues, str, type FieldErrors, type FormDraft } from "./useFormValues";

/** A step saves its values and says what went wrong, field by field. null means it worked. */
export type SubmitStep = (values: Record<string, unknown>) => Promise<FieldErrors | null>;

interface StepProps<I> {
  initial: I;
  /** Typed but not saved yet: kept by the wizard so Back and forth does not lose it. */
  draft?: FormDraft;
  onSubmit: SubmitStep;
  onBack?: () => void;
  saving: boolean;
}

/**
 * The buttons at the end of every screen: Previous on the left, Save & Continue on the right. Only the buttons: no bar, no background, and
 * nothing fixed to the window: they are at the bottom of the form, and are found by scrolling down to it.
 */
function Footer({ onBack, saving, label = "Save & Continue" }: { onBack?: () => void; saving: boolean; label?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 pt-1">
      {onBack ? (
        <Button type="button" variant="outline" onClick={onBack} disabled={saving} className="rounded-xl border-primary! px-5 text-primary hover:bg-primary-soft">
          <ArrowLeft className="size-4" aria-hidden />
          Previous
        </Button>
      ) : (
        <span />
      )}
      <Button type="submit" loading={saving} className="rounded-xl px-6">
        {label}
        <ArrowRight className="size-4" aria-hidden />
      </Button>
    </div>
  );
}

function ErrorSummary({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
      {message}
    </p>
  );
}

/** The form is long: a problem far up the page is brought into view, or the school would only see that nothing happened. */
function showFirstProblem() {
  requestAnimationFrame(() => document.querySelector('[aria-invalid="true"], [data-invalid="true"], form [role="alert"]')?.scrollIntoView?.({ block: "center", behavior: "smooth" }));
}

/**
 * Where one branch is and how to reach it: its Location and Contact cards. `prefix` names the boxes ("" for the first branch, whose boxes
 * are the school's own, "branches.0." for the next). With more than one branch, each branch also has its name and its own UDISE+ code here.
 */
export function BranchPlace({
  prefix,
  values,
  errors,
  onChange,
  onPatch,
  many,
  position,
}: {
  prefix: string;
  values: PlaceValues & { branchName: string };
  errors: FieldErrors;
  onChange: (field: keyof PlaceValues | "branchName", value: string) => void;
  /** Several boxes at once: a place chosen on the map. */
  onPatch: (patch: Partial<LocationValues>) => void;
  many: boolean;
  /** Which branch this is (0 the first): what it is called while its name is empty. */
  position: number;
}) {
  const id = (field: string) => `${prefix}${field}`;
  const err = (field: string) => errors[`${prefix}${field}`];
  return (
    <>
      <OnboardSection icon={MapPin} title="Location">
        <SchoolLocation id={`${prefix}location`} values={values} onPatch={onPatch}>
          <div className={SIDE_GRID}>
            {many && (
              <Field id={id("branchName")} label="Branch name" optional error={err("branchName")} className="col-span-full" hint={`For example Vijay Nagar. Left empty, it is called ${defaultBranchName(position)}.`}>
                <Input id={id("branchName")} icon={Building2} value={values.branchName} onChange={(e) => onChange("branchName", e.target.value)} maxLength={80} placeholder={defaultBranchName(position)} aria-invalid={!!err("branchName")} />
              </Field>
            )}
            <Field id={id("addressLine1")} label="Street address" error={err("addressLine1")} className="col-span-full">
              <Input id={id("addressLine1")} icon={MapPin} value={values.addressLine1} onChange={(e) => onChange("addressLine1", e.target.value)} autoComplete="address-line1" aria-invalid={!!err("addressLine1")} />
            </Field>
            <Field id={id("addressLine2")} label="Area, landmark" optional error={err("addressLine2")}>
              <Input id={id("addressLine2")} icon={MapPinned} value={values.addressLine2} onChange={(e) => onChange("addressLine2", e.target.value)} autoComplete="address-line2" />
            </Field>
            <Field id={id("pincode")} label="PIN code" error={err("pincode")}>
              <Input id={id("pincode")} icon={Hash} value={values.pincode} onChange={(e) => onChange("pincode", e.target.value.replace(/\D/g, ""))} inputMode="numeric" maxLength={6} autoComplete="postal-code" aria-invalid={!!err("pincode")} />
            </Field>
            <Field id={id("state")} label="State" error={err("state")}>
              <Select id={id("state")} icon={Map} value={values.state} onChange={(value) => onChange("state", value)} options={STATES} placeholder="Choose state" invalid={!!err("state")} />
            </Field>
            <Field id={id("division")} label="Division" error={err("division")}>
              <Input id={id("division")} icon={Landmark} value={values.division} onChange={(e) => onChange("division", e.target.value)} maxLength={80} placeholder="For example Bhopal" aria-invalid={!!err("division")} />
            </Field>
            <Field id={id("district")} label="District" error={err("district")}>
              <Input id={id("district")} icon={MapPinned} value={values.district} onChange={(e) => onChange("district", e.target.value)} maxLength={80} aria-invalid={!!err("district")} />
            </Field>
            <Field id={id("city")} label="City / town" error={err("city")}>
              <Input id={id("city")} icon={Building} value={values.city} onChange={(e) => onChange("city", e.target.value)} autoComplete="address-level2" aria-invalid={!!err("city")} />
            </Field>
          </div>
        </SchoolLocation>
      </OnboardSection>

      <OnboardSection icon={Phone} title="Contact">
        <div className={PAGE_GRID}>
          <Field id={id("schoolPhone")} label={many ? "Branch phone" : "School phone"} error={err("schoolPhone")}>
            <Input id={id("schoolPhone")} icon={Phone} prefix="+91" type="tel" value={values.schoolPhone} onChange={(e) => onChange("schoolPhone", e.target.value.replace(/\D/g, ""))} inputMode="numeric" maxLength={10} placeholder="10 digits" autoComplete="tel-national" aria-invalid={!!err("schoolPhone")} />
          </Field>
          {/* One email for the whole school, every branch of it: the one the sign-up link went to. Shown, never changed. */}
          <Field id={id("schoolEmail")} label="School email" error={err("schoolEmail")} hint="The email you signed up with. It cannot be changed.">
            <Input id={id("schoolEmail")} icon={Mail} type="email" value={values.schoolEmail} disabled readOnly aria-invalid={!!err("schoolEmail")} />
          </Field>
          <Field id={id("website")} label="Website" optional error={err("website")} className={many ? undefined : "sm:col-span-2"}>
            <Input id={id("website")} icon={Globe} type="url" value={values.website} onChange={(e) => onChange("website", e.target.value)} placeholder="https://school.in" aria-invalid={!!err("website")} />
          </Field>
          {many && (
            <Field id={id("udiseCode")} label="UDISE+ code" optional error={err("udiseCode")} hint="11 digits, this branch's own.">
              <Input id={id("udiseCode")} icon={Hash} value={values.udiseCode} onChange={(e) => onChange("udiseCode", e.target.value)} inputMode="numeric" maxLength={11} aria-invalid={!!err("udiseCode")} />
            </Field>
          )}
        </div>
      </OnboardSection>
    </>
  );
}

/**
 * The school and where it is: its name, type and logo, its address and contact, its size and numbers. A school with more than one branch
 * chooses how many in Basics; each branch then has a tab with its own name, address, contact and UDISE+ code.
 */
export function StepSchool({ initial, draft, onSubmit, saving }: StepProps<SchoolSteps[1] & SchoolSteps[2]>) {
  // The defaults cover answers saved before district and division existed (an input that starts as undefined makes React warn).
  const f = useFormValues(
    {
      schoolName: initial.schoolName,
      // Most schools that sign up are private: chosen to begin with, and changed in one click.
      schoolType: str(initial.schoolType) || "Private",
      addressLine1: initial.addressLine1 ?? "",
      addressLine2: initial.addressLine2 ?? "",
      pincode: initial.pincode ?? "",
      state: initial.state ?? "",
      division: initial.division ?? "",
      district: initial.district ?? "",
      city: initial.city ?? "",
      latitude: initial.latitude ?? "",
      longitude: initial.longitude ?? "",
      schoolPhone: initial.schoolPhone ?? "",
      schoolEmail: initial.schoolEmail ?? "",
      website: initial.website ?? "",
      approxStudents: str(initial.approxStudents),
      udiseCode: initial.udiseCode ?? "",
      establishedYear: str(initial.establishedYear),
      branchName: initial.branchName ?? "",
      branches: (initial.branches ?? []) as BranchDetails[],
    },
    draft
  );
  const { values: v, errors, set } = f;
  // Every branch has the school's own email.
  const branches = (v.branches as BranchDetails[]).map((b) => ({ ...b, schoolEmail: v.schoolEmail }));
  const many = branches.length > 0;
  const [tab, setTab] = useState(0);
  const open = Math.min(tab, branches.length);

  // A new branch starts with the first branch's contact and place (the same school, usually the same city): only its street, area, PIN
  // code and name are left to fill in. All of it can be changed but the email, which is the school's. The number of branches is usually
  // chosen BEFORE the first branch's address is typed, so a new branch is filled again when it is opened (and when the form is saved):
  // only boxes that are still empty and were never typed in.
  const typedIn = useRef(new Set<string>());
  const likeFirst = (branch: BranchDetails, index: number): BranchDetails => {
    if (branch.key) return branch;
    const take = SHARED_WITH_FIRST.filter((field) => !branch[field] && v[field] && !typedIn.current.has(`${index}.${field}`));
    return take.length === 0 ? branch : { ...branch, ...Object.fromEntries(take.map((field) => [field, v[field]])) };
  };
  /** The branches, each new one filled from the first; saved in the form only when that changed something. */
  function fillNewBranches(): BranchDetails[] {
    const filled = branches.map(likeFirst);
    if (filled.some((branch, i) => branch !== branches[i])) set("branches", filled);
    return filled;
  }
  function openTab(next: number) {
    if (next > 0) fillNewBranches();
    setTab(next);
  }
  function setCount(count: number) {
    const others = count - 1;
    set("branches", others <= branches.length ? branches.slice(0, others) : [...branches, ...Array.from({ length: others - branches.length }, (_, i) => likeFirst(emptyBranch(), branches.length + i))]);
    if (tab > others) setTab(others);
  }
  const setBranch = (index: number, field: keyof BranchDetails, value: string) => {
    typedIn.current.add(`${index}.${field}`);
    set("branches", branches.map((b, i) => (i === index ? { ...b, [field]: value } : b)));
    // The box's own message goes as it is typed in, as it does for the first branch.
    const box = `branches.${index}.${field}`;
    f.setErrors(Object.fromEntries(Object.entries(errors).filter(([k]) => k !== box)));
  };

  /** What the map filled in for the open branch: its boxes change together, and their messages go. */
  function patchPlace(patch: Partial<LocationValues>) {
    const boxes = Object.keys(patch) as (keyof LocationValues)[];
    if (open === 0) {
      boxes.forEach((box) => set(box, patch[box] ?? ""));
      return;
    }
    const index = open - 1;
    boxes.forEach((box) => typedIn.current.add(`${index}.${box}`));
    set("branches", branches.map((b, i) => (i === index ? { ...b, ...patch } : b)));
    f.setErrors(Object.fromEntries(Object.entries(errors).filter(([k]) => !boxes.some((box) => k === `branches.${index}.${box}`))));
  }

  /** Shows the branch with the first problem, then brings the problem into view. */
  function showProblems(found: FieldErrors) {
    const first = firstBranchWithProblem(Object.keys(found));
    if (first !== null) setTab(first);
    showFirstProblem();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const next: FieldErrors = {};
    if (v.schoolName.trim().length < 2) next.schoolName = "Enter the school name.";
    if (!v.schoolType) next.schoolType = "Choose the type of school.";
    Object.assign(next, placeErrors(v));
    // A branch whose tab was never opened still gets the first one's details before it is checked and sent.
    const filled = fillNewBranches();
    filled.forEach((b, i) => Object.assign(next, placeErrors(b, `branches.${i}.`)));
    Object.assign(next, branchNameErrors(v.branchName, filled));
    const students = Number(v.approxStudents);
    if (!Number.isInteger(students) || students < 1) next.approxStudents = "Enter the number of students.";
    if (v.establishedYear && !/^\d{4}$/.test(v.establishedYear.trim())) next.establishedYear = "Enter a 4-digit year.";
    f.setErrors(next);
    if (Object.keys(next).length > 0) {
      showProblems(next);
      return;
    }
    const serverErrors = await onSubmit({ ...v, branchName: many ? v.branchName : "", branches: filled.map((b) => ({ ...b, key: b.key || undefined })) as never });
    if (serverErrors) {
      f.setErrors(serverErrors);
      showProblems(serverErrors);
    }
  }

  const names = [v.branchName, ...branches.map((b) => b.branchName)];
  const openValues = open === 0 ? { ...v, branchName: v.branchName } : branches[open - 1];

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <OnboardSection icon={School} title="Basics">
        {/* One line on a wide screen, the same boxes whatever is chosen (nothing comes and goes): the logo (as wide as its buttons), the
            name (the widest), the type and the number of branches. Two across on a tablet, one on a phone. */}
        <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2 xl:grid-cols-[auto_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <LogoField logoUrl={initial.logoUrl ?? ""} />
          <Field id="schoolName" label="School name" error={errors.schoolName}>
            <Input id="schoolName" icon={School} value={v.schoolName} onChange={(e) => set("schoolName", e.target.value)} required autoComplete="organization" aria-invalid={!!errors.schoolName} />
          </Field>
          <Field id="schoolType" label="Type of school" error={errors.schoolType}>
            <Select id="schoolType" icon={Landmark} value={v.schoolType} onChange={(value) => set("schoolType", value)} options={SCHOOL_TYPES} placeholder="Choose type" invalid={!!errors.schoolType} />
          </Field>
          <Field id="branchCount" label="How many branches?" error={errors.branches}>
            <Select id="branchCount" icon={Building2} value={String(branches.length + 1)} onChange={(value) => setCount(Number(value))} options={BRANCH_COUNTS} />
          </Field>
        </div>
      </OnboardSection>

      {many && <BranchTabs names={names} active={open} onChange={openTab} problems={problemsByBranch(Object.keys(errors), names.length)} />}

      <div key={open} role={many ? "tabpanel" : undefined} aria-labelledby={many ? `branch-tab-${open}` : undefined} className="space-y-6">
        <BranchPlace
          prefix={open === 0 ? "" : `branches.${open - 1}.`}
          values={openValues}
          errors={errors}
          many={many}
          position={open}
          onChange={(field, value) => (open === 0 ? set(field, value) : setBranch(open - 1, field, value))}
          onPatch={patchPlace}
        />
      </div>

      <OnboardSection icon={Hash} title="Registration">
        <div className={PAGE_GRID}>
          <Field id="approxStudents" label={many ? "Students in all branches (approximately)" : "Students (approximately)"} error={errors.approxStudents}>
            <Input id="approxStudents" icon={Users} value={v.approxStudents} onChange={(e) => set("approxStudents", e.target.value.replace(/\D/g, "").slice(0, 5))} inputMode="numeric" maxLength={5} aria-invalid={!!errors.approxStudents} />
          </Field>
          {!many && (
            <Field id="udiseCode" label="UDISE+ code" optional error={errors.udiseCode} hint="11 digits, printed on your UDISE+ certificate.">
              <Input id="udiseCode" icon={Hash} value={v.udiseCode} onChange={(e) => set("udiseCode", e.target.value)} inputMode="numeric" maxLength={11} aria-invalid={!!errors.udiseCode} />
            </Field>
          )}
          <Field id="establishedYear" label="Year established" optional error={errors.establishedYear}>
            <Input id="establishedYear" icon={CalendarDays} value={v.establishedYear} onChange={(e) => set("establishedYear", e.target.value)} inputMode="numeric" maxLength={4} placeholder="For example 1998" aria-invalid={!!errors.establishedYear} />
          </Field>
        </div>
      </OnboardSection>
      <ErrorSummary message={errors._form} />
      <Footer saving={saving} />
    </form>
  );
}



/**
 * What the Academic Year and Class Sections screens start from: the saved year and boards (each medium with its plan) of every branch,
 * with any unsaved draft laid over. The other branches are always the ones School Details saved, so a draft of a branch that is gone is
 * dropped and a new branch starts with one empty board (`branchBoardsDrafts`).
 */
function academicInitial(initial: SchoolSteps[1]) {
  return {
    boards: initial.boards.length > 0 ? initial.boards.map(boardFromApi) : [emptyBoard()],
    branchBoards: branchBoardsDrafts(initial.branchBoards ?? []),
    // Named like the server's error paths ("academicYear.endDate"), so its messages land under the right box.
    "academicYear.name": initial.academicYear?.name ?? "",
    "academicYear.startDate": initial.academicYear?.startDate ?? "",
    "academicYear.endDate": initial.academicYear?.endDate ?? "",
  };
}
type AcademicValues = ReturnType<typeof academicInitial>;

/** The wizard's draft of the two screens, its other branches matched to the ones School Details saved. */
function academicDraft(initial: SchoolSteps[1], draft?: FormDraft): FormDraft | undefined {
  if (!draft?.values) return draft;
  const typed = draft.values.branchBoards as BranchBoardsDraft[] | undefined;
  return { ...draft, values: { ...draft.values, branchBoards: branchBoardsDrafts(initial.branchBoards ?? [], typed) } };
}

/** Every branch's boards, the first branch's first, with the prefix of their boxes ("boards", "branchBoards.0.boards"). */
const branchRows = (v: AcademicValues) => [
  { prefix: "boards", boards: v.boards },
  ...v.branchBoards.map((b, i) => ({ prefix: `branchBoards.${i}.boards`, boards: b.boards })),
];

/** What is wrong with the year and with each board's board and medium (the Academic Year screen's boxes), by the name of the box. */
function yearAndBoardErrors(v: AcademicValues): FieldErrors {
  const next: FieldErrors = {};
  for (const { prefix, boards } of branchRows(v)) {
    boards.forEach((entry, i) => {
      if (!entry.board) next[`${prefix}.${i}.board`] = "Choose the board.";
      if (entry.board === STATE_BOARD_CHOICE && !entry.stateBoard) next[`${prefix}.${i}.stateBoard`] = "Choose the state board.";
      if (entry.board === OTHER_CHOICE && entry.otherBoard.trim().length < 2) next[`${prefix}.${i}.otherBoard`] = "Enter the name of the board.";
      if (entry.mediums.length === 0) next[`${prefix}.${i}.mediums`] = "Choose at least one medium.";
    });
  }
  const year = checkAcademicYear(v["academicYear.name"], v["academicYear.startDate"], v["academicYear.endDate"]);
  for (const [field, message] of Object.entries(year)) if (message) next[`academicYear.${field}`] = message;
  return next;
}

/** What is wrong with each medium's classes and timing (the Class Sections screen's boxes), by the name of the box. */
function planProblems(v: AcademicValues): FieldErrors {
  const next: FieldErrors = {};
  for (const { prefix, boards } of branchRows(v)) {
    boards.forEach((entry, i) => entry.plans.forEach((plan, p) => Object.assign(next, planErrors(plan, `${prefix}.${i}.plans.${p}`))));
  }
  return next;
}

/** Whether a message from the server is about a box of the Academic Year screen (the year, or a board's board or medium, of any branch). */
const isAcademicBox = (path: string) =>
  path === "boards" ||
  path === "branchBoards" ||
  path.startsWith("academicYear") ||
  /^(branchBoards\.\d+\.)?boards(\.\d+\.(board|stateBoard|otherBoard|mediums|affiliationNumber))?$/.test(path);

/** The branches (0 the first) with something to fix, from the boxes of the boards only (a problem with the year is no branch's). */
const branchProblems = (errors: FieldErrors, count: number) =>
  problemsByBranch(Object.keys(errors).filter((k) => k.startsWith("boards") || k.startsWith("branchBoards")), count, "branchBoards");
const firstBranchOf = (errors: FieldErrors) => firstBranchWithProblem(Object.keys(errors).filter((k) => k.startsWith("boards") || k.startsWith("branchBoards")), "branchBoards");

/**
 * The Academic Year screen: the session (one for every branch), and the boards each branch follows with the medium(s) of each, a tab per
 * branch. It saves nothing by itself: the year, the boards and each medium's classes are one step on the server, saved when the next
 * screen, Class Sections, is. Continue checks these boxes and opens it; what was typed stays (the wizard keeps it) when the person goes
 * back and forth.
 */
export function StepAcademic({
  initial,
  draft,
  onContinue,
  onBack,
  errorsFromNext,
  branchName = "",
}: Omit<StepProps<SchoolSteps[1]>, "onSubmit" | "saving"> & { onContinue: () => void; errorsFromNext?: FieldErrors; branchName?: string }) {
  const f = useFormValues(academicInitial(initial), academicDraft(initial, draft), errorsFromNext);
  const { values: v, errors, set } = f;
  const names = [branchName, ...v.branchBoards.map((b) => b.branchName)];
  const many = names.length > 1;
  const [tab, setTab] = useState(() => (errorsFromNext ? (firstBranchOf(errorsFromNext) ?? 0) : 0));
  const open = Math.min(tab, names.length - 1);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const next = yearAndBoardErrors(v);
    f.setErrors(next);
    if (Object.keys(next).length > 0) {
      const first = firstBranchOf(next);
      if (first !== null) setTab(first);
      showFirstProblem();
      return;
    }
    onContinue();
  }

  const setBoards = (boards: BoardDraft[]) =>
    open === 0 ? set("boards", boards) : set("branchBoards", v.branchBoards.map((b, i) => (i === open - 1 ? { ...b, boards } : b)));

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <OnboardSection icon={CalendarDays} title="Academic year">
        <AcademicYearFields
          idPrefix="academicYear"
          values={{ name: v["academicYear.name"], startDate: v["academicYear.startDate"], endDate: v["academicYear.endDate"] }}
          errors={{ name: errors["academicYear.name"] ?? errors.academicYear, startDate: errors["academicYear.startDate"], endDate: errors["academicYear.endDate"] }}
          onChange={(field, value) => set(`academicYear.${field}`, value)}
        />
      </OnboardSection>

      {many && <BranchTabs names={names} active={open} onChange={setTab} problems={branchProblems(errors, names.length)} />}

      <div key={open} role={many ? "tabpanel" : undefined} aria-labelledby={many ? `branch-tab-${open}` : undefined}>
        <OnboardSection icon={BookOpen} title={many ? `Board and medium · ${names[open].trim() || `Branch ${open + 1}`}` : "Board and medium"}>
          <BoardsField
            value={open === 0 ? v.boards : v.branchBoards[open - 1].boards}
            onChange={setBoards}
            errors={errors}
            prefix={open === 0 ? "boards" : `branchBoards.${open - 1}.boards`}
          />
        </OnboardSection>
      </div>
      {errors.branchBoards && <ErrorSummary message={errors.branchBoards} />}
      <ErrorSummary message={errors._form} />
      <Footer onBack={onBack} saving={false} />
    </form>
  );
}

/**
 * The Class Sections screen: for each medium of each board, the classes it runs with their sections, seats and room, its timing and (for
 * Class 11 and 12) its streams; a tab per branch. Saving it saves the whole step 2: the year and every branch's boards from the screen
 * before, and these. A problem in the year or a board is shown on the Academic Year screen (`onFixAcademic` opens it with the messages),
 * a problem here under its box (its branch's tab opened).
 */
export function StepClasses({
  initial,
  draft,
  onSubmit,
  onBack,
  onFixAcademic,
  onEditYear,
  saving,
  branchName = "",
}: StepProps<SchoolSteps[1]> & { onFixAcademic: (errors: FieldErrors) => void; onEditYear: () => void; branchName?: string }) {
  const f = useFormValues(academicInitial(initial), academicDraft(initial, draft));
  const { values: v, errors, set } = f;
  // Where the frame lets this screen put its bar and Quick Fill (only used when the school has one medium in all).
  const slots = useHeaderSlots();
  const names = [branchName, ...v.branchBoards.map((b) => b.branchName)];
  const many = names.length > 1;
  const [tab, setTab] = useState(0);
  const open = Math.min(tab, names.length - 1);
  const rows = open === 0 ? v.boards : v.branchBoards[open - 1].boards;
  const prefix = open === 0 ? "boards" : `branchBoards.${open - 1}.boards`;

  const setRows = (boards: BoardDraft[]) =>
    open === 0 ? set("boards", boards) : set("branchBoards", v.branchBoards.map((b, i) => (i === open - 1 ? { ...b, boards } : b)));
  const updatePlan = (boardIndex: number, planIndex: number, next: MediumPlanDraft) =>
    setRows(rows.map((entry, b) => (b === boardIndex ? { ...entry, plans: entry.plans.map((plan, p) => (p === planIndex ? next : plan)) } : entry)));
  // What a medium is called: its board too, once the branch follows more than one, or the school has several branches (each branch can be on
  // a board of its own, so every tab says which).
  const titleOf = (entry: BoardDraft, plan: MediumPlanDraft) => `${(many || rows.length > 1) && entry.board ? `${boardLabel(entry)} · ` : ""}${plan.medium} Medium`;
  // How many mediums the open branch has, and the whole school: one in all is its own page, several are told apart by their names.
  const count = rows.reduce((n, entry) => n + entry.plans.length, 0);
  const total = branchRows(v).reduce((n, r) => n + r.boards.reduce((m, entry) => m + entry.plans.length, 0), 0);

  function showHere(found: FieldErrors) {
    f.setErrors(found);
    const first = firstBranchOf(found);
    if (first !== null) setTab(first);
    showFirstProblem();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    // The whole step is checked again, so a board changed after the screen before is not sent wrong.
    const academic = yearAndBoardErrors(v);
    if (Object.keys(academic).length > 0) {
      onFixAcademic(academic);
      return;
    }
    const next = planProblems(v);
    if (Object.keys(next).length > 0) {
      showHere(next);
      return;
    }
    f.setErrors({});
    // The month the session starts in, and the first and last class of the school, are read by the server.
    const serverErrors = await onSubmit({
      boards: v.boards.map(boardToApi),
      branchBoards: branchBoardsToApi(v.branchBoards),
      academicYear: { name: v["academicYear.name"].trim(), startDate: v["academicYear.startDate"], endDate: v["academicYear.endDate"] },
    });
    if (!serverErrors) return;
    const fixHere = Object.fromEntries(Object.entries(serverErrors).filter(([path]) => !isAcademicBox(path)));
    const fixThere = Object.fromEntries(Object.entries(serverErrors).filter(([path]) => isAcademicBox(path)));
    if (Object.keys(fixThere).length > 0) {
      onFixAcademic(fixThere);
      return;
    }
    showHere(fixHere);
  }

  return (
    <form onSubmit={submit} className="space-y-8" noValidate>
      {many && <BranchTabs names={names} active={open} onChange={setTab} problems={branchProblems(errors, names.length)} />}
      <div key={open} role={many ? "tabpanel" : undefined} aria-labelledby={many ? `branch-tab-${open}` : undefined} className="space-y-8">
        {count === 0 && (
          <p className="rounded-2xl border border-dashed border-border bg-white/70 p-5 text-center text-sm text-foreground-muted">
            Choose a board and a medium on the Academic Year screen first: each medium gets its classes here.
          </p>
        )}
        {rows.flatMap((entry, b) =>
          entry.plans.map((plan, p) => (
            <PlanSections
              key={`${open}.${b}.${plan.medium}`}
              title={titleOf(entry, plan)}
              plan={plan}
              prefix={`${prefix}.${b}.plans.${p}`}
              errors={errors}
              yearName={v["academicYear.name"]}
              showTitle={count > 1 || many}
              onChange={(next) => updatePlan(b, p, next)}
              onEditYear={onEditYear}
              slots={total === 1 ? slots : undefined}
            />
          ))
        )}
        {rows.map((_, b) => errors[`${prefix}.${b}.plans`] && (
          <p key={b} role="alert" className="text-xs font-medium text-danger">
            {errors[`${prefix}.${b}.plans`]}
          </p>
        ))}
      </div>
      <ErrorSummary message={errors._form} />
      <Footer onBack={onBack} saving={saving} />
    </form>
  );
}


export function StepProfile({ initial, draft, onSubmit, onBack, saving }: StepProps<SchoolSteps[3]>) {
  const f = useFormValues(
    {
      adminName: initial.adminName,
      designation: str(initial.designation),
      designationOther: "",
      mobile: initial.mobile,
      alternateMobile: initial.alternateMobile,
    },
    draft
  );
  const { values: v, errors, set } = f;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const next: FieldErrors = {};
    if (v.adminName.trim().length < 2) next.adminName = "Enter your full name.";
    if (!(DESIGNATIONS as readonly string[]).includes(v.designation)) next.designation = "Choose your role in the school.";
    if (!isIndianMobile(v.mobile)) next.mobile = "Enter a 10-digit mobile number.";
    if (v.alternateMobile && !isIndianMobile(v.alternateMobile)) next.alternateMobile = "Enter a 10-digit mobile number.";
    else if (v.alternateMobile && v.alternateMobile === v.mobile) next.alternateMobile = "The alternate number must be different from your mobile number.";
    f.setErrors(next);
    if (Object.keys(next).length > 0) return;
    const serverErrors = await onSubmit(v);
    if (serverErrors) f.setErrors(serverErrors);
  }

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <OnboardSection icon={UserRound} title="About you">
        {/* Saved as soon as it is chosen, like the school's logo: not a box of the form. */}
        <MyPhotoField label="Your photo" optional name={v.adminName} />
        <div className={PAGE_GRID}>
          <Field id="adminName" label="Your full name" error={errors.adminName}>
            <Input id="adminName" icon={UserRound} value={v.adminName} onChange={(e) => set("adminName", e.target.value)} autoComplete="name" aria-invalid={!!errors.adminName} />
          </Field>
          <Field id="designation" label="Your role in the school" error={errors.designation}>
            <Select id="designation" icon={BadgeCheck} value={v.designation} onChange={(d) => set("designation", d)} options={DESIGNATIONS} placeholder="Choose role" invalid={!!errors.designation} />
          </Field>
          <Field id="mobile" label="Mobile number" error={errors.mobile} hint="10 digits. We may call to verify your school.">
            <Input id="mobile" icon={Smartphone} prefix="+91" type="tel" value={v.mobile} onChange={(e) => set("mobile", e.target.value.replace(/\D/g, ""))} inputMode="numeric" maxLength={10} placeholder="10 digits" autoComplete="tel-national" aria-invalid={!!errors.mobile} />
          </Field>
          <Field id="alternateMobile" label="Alternate mobile" optional error={errors.alternateMobile}>
            <Input id="alternateMobile" icon={Smartphone} prefix="+91" type="tel" value={v.alternateMobile} onChange={(e) => set("alternateMobile", e.target.value.replace(/\D/g, ""))} inputMode="numeric" maxLength={10} placeholder="10 digits" aria-invalid={!!errors.alternateMobile} />
          </Field>
        </div>
      </OnboardSection>
      <ErrorSummary message={errors._form} />
      <Footer onBack={onBack} saving={saving} />
    </form>
  );
}
