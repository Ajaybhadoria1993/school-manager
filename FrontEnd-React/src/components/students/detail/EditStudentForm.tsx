import { useCallback, useEffect, useMemo, useState } from "react";
import { Armchair, RotateCcw, Save, Users } from "lucide-react";
import { FamilyRelationSelect } from "../FamilyRelationSelect";
import { fieldId, useStudentForm } from "../../../hooks/useStudentForm";
import { useCan } from "../../../hooks/useCan";
import { useAppDispatch } from "../../../redux/hooks";
import {
  refreshAfterSave,
  studentsApi,
  useAddStudentGuardianMutation,
  useSetPrimaryGuardianMutation,
  useMoveStudentMutation,
  useUpdateGuardianMutation,
  useUpdateStudentMutation,
} from "../../../redux/api/studentsApi";
import { getApiError } from "../../../utils/apiErrors";
import { sectionedName } from "../../../utils/academics";
import { formFromStudent, guardianChanges, isBlankGuardian, pathsToFill, placementChanges, profileChanges, withMissingParents } from "../../../utils/students";
import type { AcademicStructure, GuardianMatch, Relation, SectionItem, SectionLoad, StudentCapacity, StudentDetail } from "../../../types";
import { ModalError } from "../../ui/AppModal";
import { Card } from "../../ui/Card";
import { BoxedControls } from "../../ui/Input";
import { Button } from "../../ui/Button";
import { FieldHighlight } from "../../ui/fieldHighlight";
import { useToast } from "../../ui/toast-context";
import { AddressFields } from "../form/AddressFields";
import { AskDialog } from "../form/AskDialog";
import { CustomFields } from "../form/CustomFields";
import { FormActionBar } from "../form/FormActionBar";
import { GuardiansCard } from "../form/GuardiansCard";
import { SchoolBusCard } from "../form/SchoolBusCard";
import { StaffWardCard } from "../form/StaffWardCard";
import { MoreFields } from "../form/MoreFields";
import { PlacementFields } from "../form/PlacementFields";
import { IdFields, PreviousSchoolFields } from "../form/RecordsFields";
import type { CustomFieldDef, FieldRules } from "../../../constants/studentFields";
import { StudentFields } from "../form/StudentFields";
import { DiscardDialog, LeaveGuard } from "../../ui/LeaveGuard";
import { StudentFormHeader } from "../StudentFormHeader";
import { EditSidebar } from "./EditSidebar";

const PROFILE_PATHS = ["firstName", "lastName", "gender", "dateOfBirth", "admissionDate", "address", "bloodGroup", "category", "previousSchool"];
const PLACEMENT_PATHS = ["classId", "sectionId", "rollNumber"];
/** The form's id: the bar of buttons stands outside the form (in the layout's bottom slot), so its Save button names the form. */
const EDIT_FORM_ID = "edit-student-form";

type ServerDetail = { path: string; message: string };

/**
 * A student's page while it is being changed, laid out like the admission page (and like an edit-patient page of a clinic app): a plain
 * header with Back, the same boxes as cards on the left, filled with what is saved, the student as saved and a few tips on the right,
 * and a bar pinned to the bottom with ONE Save changes (dimmed until something differs) and Undo changes. Back asks before it throws
 * typed changes away. Nothing is sent while typing. Save sends, one after another and each with only
 * what changed: every changed guardian (PATCH /students/guardians/:id), the student's own details (PATCH /students/:id), and their
 * class, section or roll number (PATCH /students/:id/enrolment). The page on screen takes the server's answers (nothing is read
 * again); the list and the other students' pages that show this one are marked stale once, at the end. What the server refuses stays
 * typed, with its message under the box; what was saved is not sent again.
 */
export function EditStudentForm({
  student,
  structure,
  capacity,
  rules,
  custom,
  pointAtEmpty = false,
  onDone,
}: {
  student: StudentDetail;
  structure: AcademicStructure;
  capacity: StudentCapacity | undefined;
  /** What this school needs: which boxes show, as needed or optional (a needed one that is saved cannot be emptied). */
  rules: FieldRules;
  /** The school's own fields (a field that is not asked any more still shows when this student has an answer for it). */
  custom: CustomFieldDef[];
  /** "Fill in": the boxes this student still lacks are drawn with an amber ring until they are filled. */
  pointAtEmpty?: boolean;
  onDone: () => void;
}) {
  const { push } = useToast();
  const dispatch = useAppDispatch();
  const can = useCan();
  const [updateStudent] = useUpdateStudentMutation();
  const [moveStudent] = useMoveStudentMutation();
  const [updateGuardian] = useUpdateGuardianMutation();
  const [addGuardian] = useAddStudentGuardianMutation();
  const [setPrimary] = useSetPrimaryGuardianMutation();
  // A place for each parent the student lacks (a bulk upload may bring none): filled in here, added by Save.
  const [initial] = useState(() => withMissingParents(formFromStudent(student), rules));
  const classHasSections = useCallback((id: string) => !!structure.classes.find((c) => c.id === id)?.sections.length, [structure]);
  // A field of the school's own that is off is still shown (and can be changed or cleared) while this student has an answer for it.
  const [ownFields] = useState(() => custom.map((f) => (f.mode === "hidden" && student.custom?.[f.key] !== undefined ? { ...f, mode: "optional" as const } : f)));
  // The previous school is needed for Class 1 to 12 and not before it: the student's class (as it is changed here) says which.
  // "Class 5" when the class has one section, "Class 5A" when it has more.
  const fullName = (section: SectionItem) => {
    const klass = structure.classes.find((c) => c.id === section.classId);
    return klass ? sectionedName(klass.name, section.name, klass.sections.length) : `Section ${section.name}`;
  };
  const classNameOf = useCallback((id: string) => structure.classes.find((c) => c.id === id)?.name, [structure]);
  const form = useStudentForm(initial, { mode: "edit", studentId: student.id, classHasSections, rules, classNameOf, custom: ownFields });
  const lacking = useMemo(() => (pointAtEmpty ? student.missing : []), [pointAtEmpty, student.missing]);
  const pointedAt = useMemo(() => new Set(pathsToFill(lacking, form.values, ownFields).map(fieldId)), [lacking, form.values, ownFields]);
  const [saving, setSaving] = useState(false);
  const [relation, setRelation] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [overCapacityFor, setOverCapacityFor] = useState<string | null>(null);

  // The student's page turns into this form in the same place: start at its top, not wherever the page had been scrolled to.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, []);
  const [ask, setAsk] = useState<
    { kind: "full-pick"; section: SectionItem; load: SectionLoad } | { kind: "sibling"; index: number; parent: string; children: string[]; answered: Record<number, string> } | { kind: "full"; message: string } | { kind: "undo" } | { kind: "leave" } | null
  >(null);

  /** Back: straight away when nothing was typed, else after asking (typed changes would be lost). */
  const goBack = () => (form.dirty ? setAsk({ kind: "leave" }) : onDone());
  /** Undo changes: every box goes back to what is saved (what an earlier part of this Save already stored counts as saved). */
  function undoChanges() {
    form.reset(form.saved);
    setOverCapacityFor(null);
    setFormError(null);
  }

  /** `related`: the guardian places the person said the relation for. */
  async function save(allowOverCapacity: boolean, related: Record<number, string> = {}) {
    setFormError(null);
    if (!form.check()) {
      setFormError("Some boxes need a change: see the messages in red.");
      return;
    }
    const v = form.values;
    const saved = form.saved;
    const guardianEdits = v.guardians
      .map((g, i) => ({ g, i, changes: guardianChanges(g, saved.guardians[i]) }))
      .filter((edit) => edit.g.id && Object.keys(edit.changes).length > 0);
    // A parent the student did not have, whose boxes were filled in: added (a place left blank is not).
    const additions = v.guardians.map((g, i) => ({ g, i })).filter(({ g }) => !g.id && !isBlankGuardian(g));
    const profile = profileChanges(v, saved, form.custom.filter((f) => f.mode !== "hidden"));
    const placement = placementChanges(v, saved, allowOverCapacity);
    // Another saved parent was made the primary contact.
    const primary = v.guardians.find((g) => g.isPrimary && g.id);
    const newPrimary = primary && primary.id !== saved.guardians.find((g) => g.isPrimary)?.id ? primary.id : null;
    if (guardianEdits.length === 0 && additions.length === 0 && Object.keys(profile).length === 0 && !placement && !newPrimary) return;

    setSaving(true);
    const refused: ServerDetail[] = [];
    const messages: string[] = [];
    const keep = (err: unknown, at: (path: string) => string) => {
      const error = getApiError(err);
      const details = Array.isArray(error?.details) ? (error.details as ServerDetail[]) : [];
      if (details.length > 0) refused.push(...details.map((d) => ({ path: at(d.path), message: d.message })));
      else messages.push(error?.message ?? "Could not save a change.");
    };
    // Other students whose page shows this one or one of these parents: marked stale once, at the end.
    const others = new Set(student.siblings.map((s) => s.id));
    const savedGuardians: (GuardianMatch & { mobileChanged: boolean })[] = [];
    let answered = false;
    let added = false;
    let full: string | null = null;
    // A new parent whose number another student has: asked about after the rest is saved.
    let sibling: { index: number; parent: string; children: string[] } | null = null;

    for (const { g, i, changes } of guardianEdits) {
      try {
        const res = await updateGuardian({ id: g.id!, studentId: student.id, ...changes, refresh: false }).unwrap();
        savedGuardians.push({ ...res.data, mobileChanged: changes.mobile !== undefined });
        for (const child of res.data.children) if (child.id !== student.id) others.add(child.id);
        form.rebase([`guardians.${i}`]);
      } catch (err) {
        keep(err, (path) => `guardians.${i}.${path}`);
      }
    }
    for (const { g, i } of additions) {
      try {
        const res = await addGuardian({
          id: student.id,
          name: g.name.trim(),
          relation: g.relation as Relation,
          ...(g.mobile ? { mobile: g.mobile } : {}),
          ...(g.alternateMobile ? { alternateMobile: g.alternateMobile } : {}),
          ...(g.email.trim() ? { email: g.email.trim() } : {}),
          ...(g.occupation.trim() ? { occupation: g.occupation.trim() } : {}),
          ...(related[i] ? { familyRelation: related[i] } : {}),
        }).unwrap();
        // The place now holds the saved parent: Save again changes them, never adds them twice.
        const made = res.data.guardians.find((x) => x.relation === g.relation && !student.guardians.some((o) => o.id === x.id));
        if (made) form.setGuardian(i, { id: made.id });
        added = true;
        form.rebase([`guardians.${i}`]);
      } catch (err) {
        const error = getApiError(err);
        const found = (Array.isArray(error?.details) ? error.details[0] : undefined) as { parent?: string; children?: string[] } | undefined;
        if (error?.code === "GUARDIAN_EXISTS" && found?.parent && found.children) sibling = { index: i, parent: found.parent, children: found.children };
        keep(err, (path) => `guardians.${i}.${path}`);
      }
    }
    // After the parents' own changes: the new primary contact may have been given a mobile number just now.
    if (newPrimary) {
      try {
        await setPrimary({ id: student.id, guardianId: newPrimary }).unwrap();
        answered = true;
        form.rebase(v.guardians.map((_, i) => `guardians.${i}.isPrimary`));
      } catch (err) {
        keep(err, (path) => `guardians.${v.guardians.findIndex((g) => g.id === newPrimary)}.${path}`);
      }
    }
    if (Object.keys(profile).length > 0) {
      try {
        await updateStudent({ id: student.id, ...profile, refresh: false }).unwrap();
        answered = true;
        form.rebase(PROFILE_PATHS);
      } catch (err) {
        keep(err, (path) => path);
      }
    }
    if (placement) {
      try {
        await moveStudent({ id: student.id, ...placement, refresh: false }).unwrap();
        answered = true;
        form.rebase(PLACEMENT_PATHS);
      } catch (err) {
        const error = getApiError(err);
        if (error?.code === "SECTION_FULL" || error?.code === "CLASS_FULL") full = error.message;
        else keep(err, (path) => path);
      }
    }

    // The page on screen: a student's answer is already in its cache (each change writes it there). Only parents changed: their new
    // details are written into it here, so it is not read again either.
    if (!answered && savedGuardians.length > 0) {
      dispatch(
        studentsApi.util.updateQueryData("getStudent", student.id, (draft) => {
          for (const g of savedGuardians) {
            const own = draft.data.guardians.find((x) => x.id === g.id);
            if (!own) continue;
            Object.assign(own, { name: g.name, mobile: g.mobile, alternateMobile: g.alternateMobile, email: g.email, occupation: g.occupation });
            if (g.mobileChanged) own.mobileVerified = false;
          }
        })
      );
    }
    if (savedGuardians.length > 0 || answered || added) dispatch(refreshAfterSave({ studentIds: [...others] }));
    setSaving(false);

    if (full) {
      setAsk({ kind: "full", message: full });
    } else if (refused.length > 0 || messages.length > 0) {
      form.showServerErrors(refused);
      setFormError(messages[0] ?? "Some changes could not be saved: see the messages in red. The others are saved.");
      if (sibling) setAsk({ kind: "sibling", answered: related, ...(sibling as { index: number; parent: string; children: string[] }) });
    } else {
      push("success", `${student.name}'s details saved`);
      onDone();
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!saving) void save(!!form.values.sectionId && overCapacityFor === form.values.sectionId);
  }

  return (
    <>
      <form id={EDIT_FORM_ID} onSubmit={submit} noValidate className="space-y-4 lg:-mx-4 lg:-mt-3">
        <StudentFormHeader
          title="Edit student"
          subtitle={`${student.name} · ${student.admissionNumber}`}
          crumbs={[{ label: "Students", to: "/school/students" }, { label: student.name, onClick: goBack }]}
          current="Edit"
          onBack={goBack}
        />

        {formError && <ModalError message={formError} />}

        <FieldHighlight.Provider value={pointedAt}>
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <BoxedControls>
          <Card className="min-w-0 space-y-7 p-4 sm:p-5">
            <StudentFields form={form} mode="edit" index={0} />
            <PlacementFields
              form={form}
              structure={structure}
              capacity={capacity}
              ownSectionId={student.place?.sectionId ?? null}
              canAddStream={can("classes.manage")}
              studentId={student.id}
              rollKept={student.place?.rollNumber != null}
              index={1}
              onPickFull={(section, load) => setAsk({ kind: "full-pick", section, load })}
            />
            <GuardiansCard form={form} mode="edit" index={2} />
            <StaffWardCard form={form} index={3} />
            <SchoolBusCard form={form} index={4} />
            <AddressFields form={form} index={5} />
            <IdFields form={form} index={6} />
            <PreviousSchoolFields form={form} index={7} />
            <MoreFields form={form} startOpen={false} index={8} />
            <CustomFields form={form} index={9} />
          </Card>
          </BoxedControls>
          <EditSidebar student={student} />
        </div>
        </FieldHighlight.Provider>

        <FormActionBar dock>
          <Button type="button" variant="ghost" className="text-foreground-muted hover:text-danger" disabled={!form.dirty || saving} onClick={() => setAsk({ kind: "undo" })}>
            <RotateCcw className="size-4" aria-hidden />
            Undo changes
          </Button>
          <div className="flex items-center gap-3" title="Enter in any box also saves. Escape puts a box back.">
            <Button type="submit" form={EDIT_FORM_ID} size="lg" loading={saving} disabled={!form.dirty} aria-label="Save changes">
              {!saving && <Save className="size-4" aria-hidden />}
              Save changes
            </Button>
          </div>
        </FormActionBar>
      </form>

      {ask?.kind === "undo" && (
        <AskDialog title="Undo your changes?" icon={RotateCcw} confirmLabel="Undo changes" onClose={() => setAsk(null)} onConfirm={undoChanges}>
          <p>Every box goes back to what is saved. Nothing in your school changes.</p>
        </AskDialog>
      )}
      {ask?.kind === "sibling" && (
        <AskDialog
          title="Are the children related?"
          icon={Users}
          confirmLabel="Yes, save"
          disabled={!relation}
          onClose={() => setAsk(null)}
          onConfirm={() => {
            setRelation("");
            void save(!!form.values.sectionId && overCapacityFor === form.values.sectionId, { ...ask.answered, [ask.index]: relation });
          }}
        >
          <p>
            This number is {ask.parent}'s, parent of {ask.children.join(", ")}.
          </p>
          <p id="family-relation-label" className="font-semibold text-foreground">
            Relation with them
          </p>
          <FamilyRelationSelect id="family-relation" value={relation} onChange={setRelation} />
        </AskDialog>
      )}
      {/* Back only shuts the form (above); the menu, a link and the browser's Back leave the page. */}
      <LeaveGuard when={form.dirty} />
      {ask?.kind === "leave" && (
        <DiscardDialog onStay={() => setAsk(null)} onDiscard={onDone} />
      )}
      {ask?.kind === "full-pick" && (
        <AskDialog
          title={`${fullName(ask.section)} is full`}
          icon={Armchair}
          confirmLabel="Move the student here anyway"
          onClose={() => setAsk(null)}
          onConfirm={() => {
            setOverCapacityFor(ask.section.id);
            form.set("sectionId", ask.section.id);
          }}
        >
          <p>
            {ask.load.enrolled} of {ask.load.capacity} seats are taken. The student can still move here; it will have more students than
            its seats.
          </p>
        </AskDialog>
      )}
      {ask?.kind === "full" && (
        <AskDialog
          title="This section is full"
          icon={Armchair}
          confirmLabel="Move anyway"
          onClose={() => setAsk(null)}
          onConfirm={() => {
            setOverCapacityFor(form.values.sectionId);
            void save(true);
          }}
        >
          <p>{ask.message}</p>
          <p>The other changes are saved. Move the student anyway, or cancel and pick another section.</p>
        </AskDialog>
      )}
    </>
  );
}
