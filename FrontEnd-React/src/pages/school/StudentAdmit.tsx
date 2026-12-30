import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { ArrowLeft, ArrowRight, CalendarX2, CopyCheck, Eraser, Trash2, UserPlus } from "lucide-react";
import { useStudentForm } from "../../hooks/useStudentForm";
import { useGetStructureQuery } from "../../redux/api/academicsApi";
import { useAdmitStudentMutation, useGetCapacityQuery, useGetStudentSettingsQuery, useLookupGuardianMutation } from "../../redux/api/studentsApi";
import type { Arrived } from "./StudentDetail";
import { USUAL_STEPS, effectivePlacements, effectiveSteps, type CustomFieldDef, type FieldRules, type Placement, type StepDef } from "../../constants/studentFields";
import { useFieldsEditor } from "../../hooks/useFieldsEditor";
import { stepKeyOfPath, stepsFor, problemPathsOf, firstStepWithProblems, type AdmitStepKey } from "../../utils/admitSteps";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";
import { fullPlaceOf } from "../../utils/placeSeats";
import { emptyGuardian, emptyStudentForm, formatMobile, placeLabel, toAdmission, type StudentFormValues } from "../../utils/students";
import { isIndianMobile } from "../../utils/validators";
import type { AcademicStructure, GuardianMatch, Relation, StudentAddress, StudentCapacity } from "../../types";
import { AdmitStepBody } from "../../components/students/form/AdmitStepBody";
import { ManageFieldsLink } from "../../components/students/export/ManageFieldsLink";
import { useCan } from "../../hooks/useCan";
import { CustomFieldDialog } from "../../components/students/export/CustomFieldDialog";
import { AskDialog } from "../../components/students/form/AskDialog";
import { SeatsFullDialog, type SeatsUnit } from "../../components/students/form/SeatsFullDialog";
import { FormActionBar } from "../../components/students/form/FormActionBar";
import { cameFromOf } from "../../components/layout/nav-config";
import type { Crumb } from "../../components/ui/PageBackNav";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { StudentsNotice } from "../../components/students/StudentsNotice";
import { ModalError } from "../../components/ui/AppModal";
import { BoxedControls } from "../../components/ui/Input";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Skeleton } from "../../components/ui/Skeleton";
import { Steps } from "../../components/ui/Steps";
import { useToast } from "../../components/ui/toast-context";
import { useMarkInquiryAdmittedMutation } from "../../redux/api/inquiriesApi";
import { AdmissionPhotosContext, useAdmissionPhotos } from "../../hooks/useAdmissionPhotos";
import type { Inquiry, InquiryChild } from "../../types/inquiries";
import { sectionedName } from "../../utils/academics";
import { LeaveGuard } from "../../components/ui/LeaveGuard";

/** "Admit a brother or sister" on a student's page sends the family along: the parents' numbers (looked up here) and the address. */
export interface SiblingOf {
  name: string;
  guardians: { mobile: string; relation: Relation; isPrimary: boolean }[];
  address: StudentAddress;
}

/** A question the page asks before sending the admission again. */
type Ask =
  | { kind: "clear" }
  // `next`: asked when Next was pressed on the Academic step, so the form goes on to the next step once it is answered.
  | { kind: "seats"; unit: SeatsUnit; admitting: boolean; next?: boolean }
  | { kind: "duplicate"; message: string; student: { id: string; name: string; admissionNumber: string; className: string | null; sectionName: string | null; sectionCount: number; inactive?: boolean } };

/** The class (and section) a link chose (`?class=&section=`), when they are the school's: the section only if it is one of that class. */
function placeFromLink(params: URLSearchParams, structure: AcademicStructure): { classId: string; sectionId: string } | null {
  const klass = structure.classes.find((c) => c.id === params.get("class"));
  if (!klass) return null;
  // A class with just one section has it picked (there is nothing to choose); a class with several asks.
  return { classId: klass.id, sectionId: klass.sections.find((x) => x.id === params.get("section"))?.id ?? (klass.sections.length === 1 ? klass.sections[0].id : "") };
}

/** The child of an inquiry being admitted: the one whose Admit was pressed, else the first still waiting. */
function inquiryChildOf(inquiry: Inquiry, childId?: string): InquiryChild | undefined {
  return inquiry.children.find((c) => c.id === childId) ?? inquiry.children.find((c) => !c.admittedStudentId) ?? inquiry.children[0];
}

/**
 * What a family said when they inquired, as the admission form starts: that child, the class, and the parent who rang (father until the
 * receptionist says otherwise). Once another child of the inquiry is admitted, the form starts with that child's parents and address instead
 * (2026-12-29, the owner: the next child's parents need not be typed again).
 */
function fromInquiry(inquiry: Inquiry, child: InquiryChild | undefined, empty: StudentFormValues): StudentFormValues {
  const words = (child?.name ?? "").trim().split(/\s+/);
  const named = {
    firstName: words.length > 1 ? words.slice(0, -1).join(" ") : words[0] ?? "",
    lastName: words.length > 1 ? (words.at(-1) ?? "") : "",
    gender: child?.gender ? ({ male: "Male", female: "Female", other: "Other" } as const)[child.gender] : empty.gender,
    dateOfBirth: child?.dob ?? "",
    previousSchool: { ...empty.previousSchool, name: child?.previousSchool ?? "" },
  };
  if (inquiry.family) return { ...siblingValues(inquiry.family as SiblingOf, empty), ...named };
  const guardian = { ...emptyGuardian(true, "Father"), name: inquiry.parentName, mobile: isIndianMobile(inquiry.mobile) ? inquiry.mobile : "", email: inquiry.email ?? "" };
  return { ...empty, ...named, guardians: [guardian, ...empty.guardians.slice(1)] };
}

function initialValues(family: SiblingOf | undefined, rules: FieldRules, place: { classId: string; sectionId: string } | null, inquiry?: Inquiry, inquiryChildId?: string): StudentFormValues {
  const empty = { ...emptyStudentForm(rules), ...(place ?? {}) };
  if (inquiry) return fromInquiry(inquiry, inquiryChildOf(inquiry, inquiryChildId), empty);
  if (!family) return empty;
  return siblingValues(family, empty);
}

/** A brother or sister of a student: the form starts with their parents' numbers (looked up as the form opens) and their address. */
function siblingValues(family: SiblingOf, empty: StudentFormValues): StudentFormValues {
  const guardians = family.guardians
    .filter((g) => isIndianMobile(g.mobile))
    // "Admit a brother or sister": that they are related is already said (how is still asked, once).
    .map((g, i) => ({ ...emptyGuardian(g.isPrimary, g.relation), mobile: g.mobile, ...(i === 0 ? { sibling: true } : {}) }));
  if (guardians.length > 0 && !guardians.some((g) => g.isPrimary)) guardians[0].isPrimary = true;
  return {
    ...empty,
    lastName: family.name.split(" ").slice(-1)[0] ?? "",
    guardians: guardians.length > 0 ? guardians : empty.guardians,
    address: {
      line1: family.address.line1 ?? "",
      line2: family.address.line2 ?? "",
      city: family.address.city ?? "",
      state: family.address.state ?? "",
      pincode: family.address.pincode ?? "",
    },
  };
}

/** The class an inquiry asked for that child, when the school still has it (a class with several sections leaves the section to be chosen). */
function inquiryPlace(child: InquiryChild | undefined, structure: AcademicStructure): { classId: string; sectionId: string } | null {
  const klass = child?.classId ? structure.classes.find((c) => c.id === child.classId) : undefined;
  return klass ? { classId: klass.id, sectionId: klass.sections.length === 1 ? klass.sections[0].id : "" } : null;
}

const plainLink =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-all hover:bg-primary-hover";

/**
 * Students > Admit (`/school/students/new`), laid out like a new-patient page of a clinic app: a plain header (Back,
 * the title), the form as cards on the left, and on the right a live preview, how much of the form is filled in and a few tips. The one
 * **Admit** button sits in a bar pinned to the bottom of the screen, with **Clear all** beside it (dimmed until something is typed).
 * Nothing is sent while typing, except one lookup when a parent's full mobile number is typed. Admit (or Enter in a box) checks every
 * box first with the server's words; then one POST makes the student, links or makes the parents and gives them this year's class and
 * section. A full section and a possible duplicate are asked about and sent again with the answer. The class layout and the seats come
 * from what the list page already read (nothing is asked again within a minute).
 */
export default function StudentAdmitPage() {
  const location = useLocation();
  const family = (location.state as { siblingOf?: SiblingOf } | null)?.siblingOf;
  // "Admit" on an inquiry sends what the family said: the form starts with it, and the inquiry is closed once the child is admitted.
  const inquiry = (location.state as { fromInquiry?: Inquiry } | null)?.fromInquiry;
  const inquiryChildId = (location.state as { inquiryChildId?: string } | null)?.inquiryChildId;
  const inquiryChild = inquiry ? inquiryChildOf(inquiry, inquiryChildId) : undefined;
  // Opened from a filtered Students list or a class's page, the way back leads there; otherwise it returns to the main Students list.
  const from = cameFromOf(location.state);
  const crumbs = [{ label: from?.label ?? "Students", to: from?.href ?? "/school/students" }];
  const [params] = useSearchParams();
  const structureRes = useGetStructureQuery();
  const capacityRes = useGetCapacityQuery();
  // What this school needs: the form is made once it is known (a school that needs both parents starts with the father and the mother).
  const settingsRes = useGetStudentSettingsQuery();
  const structure = structureRes.data?.data;
  const capacity = capacityRes.data?.data;
  const rules = settingsRes.data?.data.fields;
  const custom = settingsRes.data?.data.customFields;
  // The steps after Parents and where the school put each detail (a server that does not send them yet: the usual ones).
  const steps = effectiveSteps(settingsRes.data?.data.steps ?? USUAL_STEPS);
  const placements = custom ? (settingsRes.data?.data.placements ?? effectivePlacements(null, custom, steps)) : undefined;

  if (!structure || !capacity || !rules || !custom || !placements) {
    return (
      <div className="space-y-6" aria-busy="true">
        <Skeleton className="h-14 rounded-2xl" />
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="space-y-6">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-56 rounded-2xl" />
            ))}
          </div>
          <Skeleton className="hidden h-72 rounded-2xl lg:block" />
        </div>
      </div>
    );
  }

  if (!capacity.academicYear) {
    return (
      <div className="space-y-6">
        <StudentFormHeader title="Add student" crumbs={crumbs} />
        <StudentsNotice
          icon={CalendarX2}
          tone="warning"
          title="Your school has no current academic year yet"
          actions={
            <Link to="/dashboard" className={plainLink}>
              Go to the dashboard
            </Link>
          }
        >
          <p>A student is admitted into a class and section of an academic year. Set the year up on the dashboard first.</p>
        </StudentsNotice>
      </div>
    );
  }

  return <AdmitForm structure={structure} capacity={capacity} rules={rules} custom={custom} placements={placements} steps={steps} family={family} inquiry={inquiry} inquiryChildId={inquiryChild?.id} crumbs={crumbs} place={placeFromLink(params, structure) ?? inquiryPlace(inquiryChild, structure)} year={capacity.academicYear.name} />;
}

/** The form's id: the bar of buttons stands outside the form (in the layout's bottom slot), so its Next / Admit button names the form. */
const ADMIT_FORM_ID = "admit-student-form";

function AdmitForm({
  structure,
  capacity,
  rules,
  custom,
  placements,
  steps,
  family,
  inquiry,
  inquiryChildId,
  crumbs,
  place,
  year,
}: {
  structure: AcademicStructure;
  capacity: StudentCapacity;
  rules: FieldRules;
  custom: CustomFieldDef[];
  /** The step each detail the school may move is asked in (Manage fields). */
  placements: Placement[];
  /** The steps after Parents, in order: More details and the school's own. */
  steps: StepDef[];
  family: SiblingOf | undefined;
  /** The inquiry the form was opened from, and which of its children is being admitted. */
  inquiry: Inquiry | undefined;
  inquiryChildId?: string;
  /** The way back, under the title: where the person opened the form from. */
  crumbs: Crumb[];
  /** Chosen by the link the form was opened from (a class's page): the class and section start filled in. */
  place: { classId: string; sectionId: string } | null;
  year: string;
}) {
  const can = useCan();
  const navigate = useNavigate();
  const { push } = useToast();
  const [lookupGuardian] = useLookupGuardianMutation();
  const [admit, { isLoading: sending }] = useAdmitStudentMutation();
  const [closeInquiry] = useMarkInquiryAdmittedMutation();
  // The student's photo (Personal info) and the parents' (Parents step): saved once the child is admitted.
  const photos = useAdmissionPhotos();

  const classHasSections = useCallback((id: string) => !!structure.classes.find((c) => c.id === id)?.sections.length, [structure]);
  const lookup = useCallback(async (mobile: string): Promise<GuardianMatch | null> => (await lookupGuardian({ mobile }).unwrap()).data.guardian, [lookupGuardian]);
  const [initial] = useState(() => initialValues(family, rules, place, inquiry, inquiryChildId));
  // The previous school is needed for Class 1 to 12 and not before it: the class chosen says which.
  const classNameOf = useCallback((id: string) => structure.classes.find((c) => c.id === id)?.name, [structure]);
  const form = useStudentForm(initial, { mode: "admit", classHasSections, lookup, rules, classNameOf, custom });

  // "Add your own field" on the last step: the field is saved in the school's settings at once (one request) and asked right here,
  // so what has been typed stays. It is the school's own: no other school sees it.
  const fieldsEditor = useFieldsEditor();
  // The step the button was pressed on: the new field is asked there.
  const [addingField, setAddingField] = useState<string | null>(null);
  const [addingBusy, setAddingBusy] = useState(false);
  async function addField(field: CustomFieldDef) {
    setAddingBusy(true);
    const result = await fieldsEditor.addField(field, addingField ?? "more");
    setAddingBusy(false);
    if (result !== "saved") return;
    setAddingField(null);
    push("success", `${field.label} added: Add student asks it from now on`);
  }

  // A full section (or class) the person said "add seats" to: the seats it will have, sent with the admission. Keyed by the place, so
  // picking another place forgets it.
  const [raise, setRaise] = useState<{ key: string; to: number } | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // The steps: Personal info, Academic, Parents and (when the school asks anything of it) More details. The form's values live in
  // `form`, so going back and forth loses nothing; a step is passed when Next is pressed with its boxes right.
  // (the school's own fields of the class picked: a field for Class 11 and 12 only makes no step for a student of LKG)
  const stepList = useMemo(() => stepsFor(form.rules ?? rules, form.custom, placements, steps), [form.rules, rules, form.custom, placements, steps]);
  const [position, setPosition] = useState(0);
  const [furthest, setFurthest] = useState(0);
  const [passed, setPassed] = useState<AdmitStepKey[]>([]);
  // Boxes to put the focus on once the step that has them is on screen (a refusal about an earlier step opens it first).
  const [focusPaths, setFocusPaths] = useState<string[] | null>(null);
  const at = Math.min(position, stepList.length - 1);
  const stepKey = stepList[at].key;
  const last = at === stepList.length - 1;

  const openStep = useCallback((index: number) => {
    setPosition(index);
    setFurthest((f) => Math.max(f, index));
  }, []);
  // A new step starts at the top of the page, not wherever the last one was scrolled to.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [at]);
  useEffect(() => {
    if (!focusPaths) return;
    form.focusFirst(focusPaths);
    setFocusPaths(null);
  }, [focusPaths, form]);

  /** Opens the step of the first of these boxes that belongs to a step of this form, and puts the focus there. */
  function showStepOf(paths: string[]) {
    for (const path of paths) {
      const index = stepList.findIndex((s) => s.key === stepKeyOfPath(path, placements));
      if (index < 0) continue;
      openStep(index);
      setFocusPaths(paths.filter((p) => stepKeyOfPath(p, placements) === stepList[index].key));
      return;
    }
  }

  /** Next step: this step's boxes are checked on their own; wrong ones show their message, otherwise the next step opens. */
  function goNext() {
    const wrong = problemPathsOf(form.problems, stepKey, placements);
    if (wrong.length > 0) {
      form.reveal(wrong);
      return;
    }
    // The place that is picked has no seat left (a link from a class's page can pick one, so it was never asked at a pick): it is asked
    // about here, in the Academic step, and the form goes on once it is answered (a seat added, or sections made). Cancel stays here.
    if (stepKey === "academic" && raisedTo === null) {
      const full = fullPlaceOf(form.values, structure, capacity);
      if (full) {
        setAsk({ kind: "seats", admitting: false, next: true, unit: unitOf(full.classId, full.sectionId, full.enrolled, full.capacity) });
        return;
      }
    }
    advance();
  }

  /** The step is passed: the next one opens. */
  function advance() {
    setPassed((p) => (p.includes(stepKey) ? p : [...p, stepKey]));
    openStep(at + 1);
  }

  // A brother or sister: their parents' numbers are looked up once, as if they had been typed.
  const lookedUpFamily = useRef(false);
  useEffect(() => {
    if (lookedUpFamily.current || (!family && !inquiry)) return;
    lookedUpFamily.current = true;
    form.values.guardians.forEach((g, i) => {
      if (isIndianMobile(g.mobile)) {
        form.setGuardian(i, { lookedUp: g.mobile });
        void form.lookUp(g.key, g.mobile);
      }
    });
  }, [family, inquiry, form]);

  async function send(flags: { allowOverCapacity: boolean; confirmNotDuplicate: boolean; raiseSeatsTo?: number }, put?: { sectionId: string }) {
    setFormError(null);
    try {
      const res = await admit(toAdmission(put ? { ...form.values, ...put } : form.values, flags, form.custom.filter((f) => f.mode !== "hidden"))).unwrap();
      push("success", res.message ?? `${res.data.name} admitted`);
      if (flags.raiseSeatsTo) push("info", `The seats of ${placeName(put?.sectionId ?? form.values.sectionId)} are now ${flags.raiseSeatsTo}.`);
      // The family inquired first: the inquiry is closed as Admitted. The student is made either way, so a failure here is only said.
      // The photos: the child is admitted either way, so a photo that is not saved is only said.
      const lostPhotos = await photos.saveFor(res.data, form.values.guardians);
      if (lostPhotos > 0) push("info", lostPhotos === 1 ? "A photo was not saved. Add it on the student's page." : `${lostPhotos} photos were not saved. Add them on the student's page.`);
      if (inquiry) await closeInquiry({ id: inquiry.id, studentId: res.data.id, childId: inquiryChildId }).unwrap().catch(() => push("info", "The student is admitted. Mark the inquiry as admitted on its page."));
      const arrived: Arrived = { admitted: true };
      navigate(`/school/students/${res.data.id}`, { state: arrived });
    } catch (err) {
      const error = getApiError(err);
      const first = (Array.isArray(error?.details) ? error.details[0] : undefined) as Record<string, unknown> | undefined;
      if ((error?.code === "SECTION_FULL" || error?.code === "CLASS_FULL") && first && typeof first.capacity === "number" && typeof first.enrolled === "number") {
        // Full after all (it filled up since the page was opened, or the class was never asked about): the same question as picking it.
        setAsk({ kind: "seats", admitting: true, unit: unitOf(form.values.classId, form.values.sectionId || null, first.enrolled, first.capacity) });
      } else if (error?.code === "DUPLICATE_STUDENT" && first?.student) {
        setAsk({ kind: "duplicate", message: error.message, student: first.student as Extract<Ask, { kind: "duplicate" }>["student"] });
      } else if (error?.code === "GUARDIAN_EXISTS" && first?.guardian) {
        const index = Number(/^guardians\.(\d+)\./.exec(String(first.path))?.[1] ?? 0);
        form.showMatch(index, first.guardian as GuardianMatch);
        setFormError(`${(first.guardian as GuardianMatch).name} is already in your school with this mobile number. They are shown below: say whether this child is related to theirs, then press Admit again.`);
        showStepOf(["guardians"]);
      } else if (!form.showServerErrors(error?.details)) {
        setFormError(error?.message ?? "Could not admit the student. Please try again.");
      } else {
        setFormError(error?.message === "Invalid request data" ? "Some boxes need a change: see the messages in red." : (error?.message ?? null));
        // The messages are under their boxes: open the step of the first one.
        showStepOf((error?.details as { path?: unknown }[]).map((d) => String(d.path ?? "")));
      }
    }
  }

  const placeKey = (classId: string, sectionId: string | null) => (sectionId ? `section:${sectionId}` : `class:${classId}`);
  /** The seats the place that is picked now will be raised to, when the person said so. */
  const raisedTo = raise && raise.key === placeKey(form.values.classId, form.values.sectionId || null) ? raise.to : null;
  const flags = () => ({ allowOverCapacity: false, confirmNotDuplicate: false, ...(raisedTo !== null ? { raiseSeatsTo: raisedTo } : {}) });

  /** "Class 5" (one section or none) or "Class 5A": the place a student is put in (the names of the school as they are now). */
  function placeName(sectionId: string | null | undefined): string {
    const klass = structure.classes.find((c) => c.id === form.values.classId);
    const section = klass?.sections.find((x) => x.id === sectionId);
    return klass ? sectionedName(klass.name, section?.name ?? null, klass.sections.length) : "The class";
  }

  /** The place that is full, described for the dialog (the numbers come from what the server or the seat counts said). */
  function unitOf(classId: string, sectionId: string | null, enrolled: number, seats: number): SeatsUnit {
    const klass = structure.classes.find((c) => c.id === classId);
    const section = klass?.sections.find((x) => x.id === sectionId);
    return { classId, className: klass?.name ?? "The class", sectionId, sectionName: section?.name ?? null, sectionCount: klass?.sections.length ?? 0, enrolled, capacity: seats };
  }

  /** Enter in a box or the button: on a step before the last it goes to the next step; on the last one it admits. */
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (sending) return;
    setFormError(null);
    if (!last) {
      goNext();
      return;
    }
    if (!form.check()) {
      setFormError("Some boxes need a change: see the messages in red.");
      // Every box of every step is checked: the first step with a wrong one is opened (it may be an earlier one).
      const first = firstStepWithProblems(form.problems, stepList, placements);
      if (first >= 0 && first !== at) showStepOf(problemPathsOf(form.problems, stepList[first].key, placements));
      return;
    }
    void send(flags());
  }

  /** Clear all: every box goes back to empty (the parents of a brother or sister too), and what was asked or refused is forgotten. */
  function clearAll() {
    form.reset(emptyStudentForm(rules));
    photos.clear();
    setRaise(null);
    setFormError(null);
    setPosition(0);
    setFurthest(0);
    setPassed([]);
  }

  return (
    <>
      <LeaveGuard when={form.dirty}>
        <p>The student is not admitted yet. If you leave now, everything you typed is lost.</p>
      </LeaveGuard>
      <BoxedControls>
      <AdmissionPhotosContext.Provider value={photos.value}>
      <form id={ADMIT_FORM_ID} onSubmit={submit} noValidate className="space-y-4 lg:-mx-4 lg:-mt-3">
        <StudentFormHeader
          title="Add student"
          crumbs={crumbs}
          subtitle={family ? `A brother or sister of ${family.name} · ${year}` : `Academic year ${year}`}
          actions={
            can("students.settings") && (
            <ManageFieldsLink
              from="admit"
            />
            )
          }
        />

        {formError && <ModalError message={formError} />}

        <Card className="px-4 py-3 sm:px-5">
          <Steps steps={stepList} active={at} completed={stepList.flatMap((s, i) => (passed.includes(s.key) ? [i] : []))} furthest={furthest} onSelect={openStep} />
        </Card>

        {/* `key` gives each step a fresh start (its animation); the values are the form's, so nothing typed is lost by moving. */}
        <Card key={stepKey} className="rise-in space-y-7 p-4 sm:p-5">
            <AdmitStepBody
              form={form}
              stepKey={stepKey}
              placements={placements}
              steps={steps}
              structure={structure}
              capacity={capacity}
              raisedTo={raisedTo}
              onPickFull={(section, load) => setAsk({ kind: "seats", admitting: false, unit: unitOf(section.classId, section.id, load.enrolled, load.capacity ?? 0) })}
              onFullClass={(klass, enrolled, seats) => setAsk({ kind: "seats", admitting: false, unit: unitOf(klass.id, null, enrolled, seats) })}
              onAddField={(step) => {
                fieldsEditor.setError(null);
                setAddingField(step);
              }}
              canAddStream={can("classes.manage")}
            />
        </Card>

        <FormActionBar dock>
          <Button type="button" variant="ghost" className="text-foreground-muted hover:text-danger" disabled={!form.dirty || sending} onClick={() => setAsk({ kind: "clear" })}>
            <Trash2 className="size-4" aria-hidden />
            Clear all
          </Button>
          {/* Where the student is in the steps (the stepper above scrolls away); the keys it answers to are in the tooltip, not on the page. */}
          <div
            className="hidden min-w-0 flex-1 items-center justify-center gap-3 md:flex"
            title={last ? "Enter in any box also admits. Escape puts a box back." : "Enter in a box goes to the next step. Escape puts a box back."}
          >
            <span className="whitespace-nowrap text-xs font-semibold text-foreground-muted">
              Step {at + 1} of {stepList.length} <span aria-hidden>·</span> <span className="text-foreground">{stepList[at].label}</span>
            </span>
            <span aria-hidden className="flex gap-1">
              {stepList.map((s, i) => (
                <span key={s.key} className={cn("h-1.5 w-7 rounded-full transition-colors", i < at ? "bg-primary/50" : i === at ? "bg-primary" : "bg-border")} />
              ))}
            </span>
          </div>
          <div className="flex items-center gap-3">
            {at > 0 && (
              <Button type="button" variant="outline" size="lg" disabled={sending} aria-label="Previous step" onClick={() => openStep(at - 1)}>
                <ArrowLeft className="size-4" aria-hidden />
                Back
              </Button>
            )}
            {last ? (
              <Button type="submit" form={ADMIT_FORM_ID} size="lg" loading={sending} disabled={!form.dirty} aria-label="Admit the student">
                {!sending && <UserPlus className="size-4" aria-hidden />}
                Admit student
              </Button>
            ) : (
              <Button type="submit" form={ADMIT_FORM_ID} size="lg">
                Next step
                <ArrowRight className="size-4" aria-hidden />
              </Button>
            )}
          </div>
        </FormActionBar>
      </form>
      </AdmissionPhotosContext.Provider>
      </BoxedControls>

      {/* Outside the form: a dialog's buttons must not submit it. */}
      {addingField !== null && (
        <CustomFieldDialog
          field={null}
          others={custom}
          busy={addingBusy}
          error={fieldsEditor.error}
          onClose={() => setAddingField(null)}
          onSave={(field) => void addField(field)}
        />
      )}
      {ask?.kind === "clear" && (
        <AskDialog title="Clear the whole form?" icon={Eraser} confirmLabel="Clear all" onClose={() => setAsk(null)} onConfirm={clearAll}>
          <p>Everything you typed is removed and the boxes are empty again. Nothing has been saved yet, so nothing is deleted from your school.</p>
        </AskDialog>
      )}
      {ask?.kind === "seats" && (
        <SeatsFullDialog
          unit={ask.unit}
          structure={structure}
          canMakeSections={can("classes.manage")}
          admitting={ask.admitting}
          onClose={() => setAsk(null)}
          freeSections={
            // The class's other sections with a seat to spare, for the full one's student to go to instead.
            ask.unit.sectionId
              ? (structure.classes.find((c) => c.id === ask.unit.classId)?.sections ?? []).flatMap((section) => {
                  const load = capacity?.sections.find((l) => l.sectionId === section.id);
                  if (section.id === ask.unit.sectionId || !load || (load.seatsLeft !== null && load.seatsLeft <= 0)) return [];
                  return [{ id: section.id, name: section.name, free: load.seatsLeft }];
                })
              : []
          }
          onUseSection={(section) => {
            const { admitting, next: goOn } = ask;
            setAsk(null);
            setRaise(null);
            form.set("sectionId", section.id);
            if (admitting) void send({ allowOverCapacity: false, confirmNotDuplicate: false }, { sectionId: section.id });
            else if (goOn) advance();
          }}
          onAddSeats={(to) => {
            const { unit } = ask;
            setAsk(null);
            setRaise({ key: placeKey(unit.classId, unit.sectionId), to });
            // A full section that was only picked is picked now; the seats are raised when the student is admitted.
            if (unit.sectionId) form.set("sectionId", unit.sectionId);
            if (ask.admitting) void send({ ...flags(), raiseSeatsTo: to });
            else if (ask.next) advance();
          }}
          onSectionAdded={(section) => {
            const { admitting, next: goOn, unit } = ask;
            setAsk(null);
            setRaise(null);
            form.set("sectionId", section.id);
            push("success", `${sectionedName(unit.className, section.name, 2)} added.`);
            if (admitting) void send({ allowOverCapacity: false, confirmNotDuplicate: false }, { sectionId: section.id });
            else if (goOn) advance();
          }}
          onDivided={(section, result) => {
            const { admitting, next: goOn } = ask;
            setAsk(null);
            setRaise(null);
            form.set("sectionId", section.id);
            push("success", `${result.class.name} is divided into ${result.sections.map((x) => x.name).join(", ")}.`);
            if (admitting) void send({ allowOverCapacity: false, confirmNotDuplicate: false }, { sectionId: section.id });
            else if (goOn) advance();
          }}
        />
      )}
      {ask?.kind === "duplicate" && (
        <AskDialog
          title={ask.student.inactive ? "This child is already in your school, as an inactive student" : "This child may already be admitted"}
          icon={CopyCheck}
          confirmLabel="It is another child: admit"
          onClose={() => setAsk(null)}
          onConfirm={() => void send({ ...flags(), confirmNotDuplicate: true })}
        >
          <p>
            <Link to={`/school/students/${ask.student.id}`} className="font-semibold text-primary-deep underline-offset-2 hover:underline">
              {ask.student.name} ({ask.student.admissionNumber})
            </Link>{" "}
            has the same name, the same date of birth and the same primary parent ({formatMobile(form.values.guardians.find((g) => g.isPrimary)?.mobile)}), in{" "}
            {placeLabel(ask.student.className ? { className: ask.student.className, sectionName: ask.student.sectionName, sectionCount: ask.student.sectionCount } : null)}.
          </p>
          {ask.student.inactive && (
            <p>
              <span className="font-semibold text-foreground">Inactive</span> means they left the school: open their page and press Make active, with all their details as they were, instead of admitting them again.
            </p>
          )}
          <p>If it is the same child, cancel: nothing is saved. Twins or another child with the same name? Admit them.</p>
        </AskDialog>
      )}
    </>
  );
}
