import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Armchair, Pencil, Save, Users } from "lucide-react";
import { FamilyRelationSelect } from "../FamilyRelationSelect";
import { fieldId, useStudentForm } from "../../../hooks/useStudentForm";
import { useCan } from "../../../hooks/useCan";
import { useAppDispatch } from "../../../redux/hooks";
import { useGetStructureQuery } from "../../../redux/api/academicsApi";
import {
  refreshAfterSave,
  studentsApi,
  useAddStudentGuardianMutation,
  useGetCapacityQuery,
  useGetStudentSettingsQuery,
  useMoveStudentMutation,
  useSetPrimaryGuardianMutation,
  useUpdateGuardianMutation,
  useUpdateStudentMutation,
} from "../../../redux/api/studentsApi";
import { getApiError } from "../../../utils/apiErrors";
import { sectionedName } from "../../../utils/academics";
import { formFromStudent, guardianChanges, isBlankGuardian, pathsToFill, placementChanges, profileChanges, withMissingParents } from "../../../utils/students";
import { openRules, sectionOfPath, SECTION_TITLES, type StudentSection } from "../../../utils/studentSections";
import type { CustomFieldDef, FieldRules, MovableKey } from "../../../constants/studentFields";
import { STUDENT_MARKS } from "../../../constants/studentMarks";
import type { AcademicStructure, GuardianMatch, Relation, SectionItem, SectionLoad, StudentCapacity, StudentDetail } from "../../../types";
import { AppModal, ModalError } from "../../ui/AppModal";
import { Button } from "../../ui/Button";
import { BoxedControls } from "../../ui/Input";
import { Skeleton } from "../../ui/Skeleton";
import { FieldHighlight } from "../../ui/fieldHighlight";
import { useToast } from "../../ui/toast-context";
import { AddressFields } from "../form/AddressFields";
import { AskDialog } from "../form/AskDialog";
import { CustomFields } from "../form/CustomFields";
import { FieldBox, TickBox } from "../form/FieldBox";
import { PlainSections } from "../form/plainSections";
import { FORM_GRID } from "../form/formGrid";
import { GuardiansCard } from "../form/GuardiansCard";
import { PlacementFields } from "../form/PlacementFields";
import { IdFields, PreviousSchoolFields } from "../form/RecordsFields";
import { SchoolBusCard } from "../form/SchoolBusCard";
import { StaffWardCard } from "../form/StaffWardCard";
import { StudentFields } from "../form/StudentFields";
import { ConcessionBlock } from "./FeeConcession";
import { DiscardDialog, LeaveGuard } from "../../ui/LeaveGuard";

const PROFILE_PATHS = [
  "firstName", "lastName", "gender", "dateOfBirth", "admissionDate", "address", "bloodGroup", "category", "previousSchool", "house", "religion",
  "aadhaarNumber", "samagraId", "apaarId", "pen", "srNumber", "formNumber", "nationality", "emergencyMobile", "disability", "medicalNotes",
  "rteSeat", "bpl", "hosteler", "tuitionOnly", "transportRoute", "transportStop", "schoolBus", "staffWard", "custom",
];
const PLACEMENT_PATHS = ["classId", "sectionId", "rollNumber"];
const MORE_BOXES: MovableKey[] = ["religion", "nationality", "emergencyMobile", "disability", "medicalNotes"];
const FORM_ID = "student-section-form";

type ServerDetail = { path: string; message: string };

/**
 * The Edit of one part of a student's page (2026-12-27, the owner: no separate edit page; each part has its own Edit, and the boxes of
 * that part only, with Save). The window reads what it needs when it opens: the school's settings (which boxes, needed or optional), and
 * for Academic Details the classes and the seats. `focus` puts the cursor in one box (Add beside a "Not given"); `pointAtEmpty` rings
 * the boxes the student still lacks (Fill in).
 */
export function SectionEditDialog({
  student,
  section,
  focus,
  pointAtEmpty = false,
  onClose,
}: {
  student: StudentDetail;
  section: StudentSection;
  focus?: string;
  pointAtEmpty?: boolean;
  onClose: () => void;
}) {
  const academic = section === "academic";
  const settingsRes = useGetStudentSettingsQuery();
  const structureRes = useGetStructureQuery(undefined, { skip: !academic });
  const capacityRes = useGetCapacityQuery(undefined, { skip: !academic });
  const settings = settingsRes.data?.data;
  const structure = structureRes.data?.data;
  const failed = settingsRes.error ?? (academic ? structureRes.error : undefined);

  if (!settings || (academic && !structure)) {
    return (
      <AppModal title={SECTION_TITLES[section]} icon={Pencil} size="lg" onClose={onClose}>
        {failed ? <ModalError message={getApiError(failed)?.message ?? "Could not open this part. Try again."} /> : <Skeleton className="h-48 rounded-xl" />}
      </AppModal>
    );
  }
  return (
    <SectionForm
      student={student}
      section={section}
      focus={focus}
      pointAtEmpty={pointAtEmpty}
      rules={settings.fields}
      custom={settings.customFields}
      structure={structure ?? { classes: [] } as unknown as AcademicStructure}
      capacity={capacityRes.data?.data}
      onClose={onClose}
    />
  );
}

function SectionForm({
  student,
  section,
  focus,
  pointAtEmpty,
  rules: schoolRules,
  custom,
  structure,
  capacity,
  onClose,
}: {
  student: StudentDetail;
  section: StudentSection;
  focus?: string;
  pointAtEmpty: boolean;
  rules: FieldRules;
  custom: CustomFieldDef[];
  structure: AcademicStructure;
  capacity: StudentCapacity | undefined;
  onClose: () => void;
}) {
  const { push } = useToast();
  const dispatch = useAppDispatch();
  const can = useCan();
  const [updateStudent] = useUpdateStudentMutation();
  const [moveStudent] = useMoveStudentMutation();
  const [updateGuardian] = useUpdateGuardianMutation();
  const [addGuardian] = useAddStudentGuardianMutation();
  const [setPrimary] = useSetPrimaryGuardianMutation();
  // Every row of the page can be filled in here: a detail the school does not ask on Add student is offered as optional.
  // The bus pickup and drop are asked under "School bus needed" while it is on (SchoolBusCard).
  const [rules] = useState(() => openRules(schoolRules));
  // A place for each parent the student lacks (a bulk upload may bring none): filled in here, added by Save.
  const [initial] = useState(() => (section === "parents" ? withMissingParents(formFromStudent(student), rules) : formFromStudent(student)));
  const [ownFields] = useState(() => custom.map((f) => (f.mode === "hidden" && student.custom?.[f.key] !== undefined ? { ...f, mode: "optional" as const } : f)));
  const classHasSections = useCallback((id: string) => !!structure.classes.find((c) => c.id === id)?.sections.length, [structure]);
  const classNameOf = useCallback((id: string) => structure.classes.find((c) => c.id === id)?.name ?? (id === student.place?.classId ? student.place?.className : undefined), [structure, student.place]);
  const form = useStudentForm(initial, { mode: "edit", studentId: student.id, classHasSections: section === "academic" ? classHasSections : () => !!student.place?.sectionId, rules, classNameOf, custom: ownFields });
  const lacking = useMemo(() => (pointAtEmpty ? student.missing : []), [pointAtEmpty, student.missing]);
  const toFill = useMemo(() => pathsToFill(lacking ?? [], form.values, ownFields).filter((p) => sectionOfPath(p) === section), [lacking, form.values, ownFields, section]);
  const pointedAt = useMemo(() => new Set(toFill.map(fieldId)), [toFill]);
  const [saving, setSaving] = useState(false);
  const [relation, setRelation] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [overCapacityFor, setOverCapacityFor] = useState<string | null>(null);
  const [ask, setAsk] = useState<
    | { kind: "full-pick"; section: SectionItem; load: SectionLoad }
    | { kind: "sibling"; index: number; parent: string; children: string[]; answered: Record<number, string> }
    | { kind: "full"; message: string }
    | { kind: "leave" }
    | null
  >(null);

  // The box asked for (Add beside a "Not given"), else the first one still empty (Fill in): the cursor is put there once the window is open.
  // Only a box that is typed in takes it: a dropdown is not opened by itself.
  // Not once the person has clicked or typed in the window themselves.
  const [firstFocus] = useState(() => (focus ? [focus] : toFill));
  const usedByHand = useRef(false);
  useEffect(() => {
    if (firstFocus.length === 0) return;
    const timer = window.setTimeout(() => {
      if (usedByHand.current) return;
      const box = firstFocus.map((path) => document.getElementById(fieldId(path))).find((el) => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement);
      box?.focus();
      box?.scrollIntoView?.({ block: "center" });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [firstFocus]);

  const fullName = (s: SectionItem) => {
    const klass = structure.classes.find((c) => c.id === s.classId);
    return klass ? sectionedName(klass.name, s.name, klass.sections.length) : `Section ${s.name}`;
  };

  /** Cancel, the cross or a click outside: straight away when nothing was typed, else after asking. */
  const close = () => (form.dirty ? setAsk({ kind: "leave" }) : onClose());

  /** `related`: the guardian places the person said the relation for. */
  async function save(allowOverCapacity: boolean, related: Record<number, string> = {}) {
    setFormError(null);
    // Nothing typed: Save only closes the window (a box another upload left empty is not asked for here).
    if (!form.dirty) {
      onClose();
      return;
    }
    // Only this part's boxes are checked: what another part lacks is filled in there (it is not on screen here).
    const wrong = Object.keys(form.problems).filter((p) => sectionOfPath(p) === section);
    if (wrong.length > 0) {
      form.reveal(wrong);
      setFormError("Some boxes need a change: see the messages in red.");
      return;
    }
    const v = form.values;
    const saved = form.saved;
    const guardianEdits = v.guardians.map((g, i) => ({ g, i, changes: guardianChanges(g, saved.guardians[i]) })).filter((e) => e.g.id && Object.keys(e.changes).length > 0);
    const additions = v.guardians.map((g, i) => ({ g, i })).filter(({ g }) => !g.id && !isBlankGuardian(g));
    const profile = profileChanges(v, saved, form.custom.filter((f) => f.mode !== "hidden"));
    const placement = placementChanges(v, saved, allowOverCapacity);
    const primary = v.guardians.find((g) => g.isPrimary && g.id);
    const newPrimary = primary && primary.id !== saved.guardians.find((g) => g.isPrimary)?.id ? primary.id : null;
    if (guardianEdits.length === 0 && additions.length === 0 && Object.keys(profile).length === 0 && !placement && !newPrimary) {
      onClose();
      return;
    }

    setSaving(true);
    const refused: ServerDetail[] = [];
    const messages: string[] = [];
    const keep = (err: unknown, at: (path: string) => string) => {
      const error = getApiError(err);
      const details = Array.isArray(error?.details) ? (error.details as ServerDetail[]) : [];
      if (details.length > 0) refused.push(...details.map((d) => ({ path: at(d.path), message: d.message })));
      else messages.push(error?.message ?? "Could not save a change.");
    };
    const others = new Set(student.siblings.map((s) => s.id));
    const savedGuardians: (GuardianMatch & { mobileChanged: boolean })[] = [];
    let answered = false;
    let added = false;
    let full: string | null = null;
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

    // Only parents changed: their new details are written into the page's copy here, so it is not read again.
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
      // A refusal about a box of another part is not on screen here: its words are said at the top.
      const elsewhere = refused.find((r) => sectionOfPath(r.path) !== section)?.message;
      setFormError(messages[0] ?? elsewhere ?? "Some changes could not be saved: see the messages in red. The others are saved.");
      if (sibling) setAsk({ kind: "sibling", answered: related, ...sibling });
    } else {
      push("success", `${SECTION_TITLES[section]} saved`);
      onClose();
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!saving) void save(!!form.values.sectionId && overCapacityFor === form.values.sectionId);
  }

  // One part's boxes: the window's title says which part it is, so a part with one card shows its boxes without the card's strip.
  const body = (() => {
    switch (section) {
      case "personal":
        return <StudentFields form={form} mode="edit" extras={["bloodGroup"]} />;
      case "academic":
        return (
          // The House sits in the line of the section and the roll number (2026-12-27, owner: the window was too tall).
          <PlacementFields
            form={form}
            structure={structure}
            capacity={capacity}
            ownSectionId={student.place?.sectionId ?? null}
            canAddStream={can("classes.manage")}
            studentId={student.id}
            rollKept={student.place?.rollNumber != null}
            onPickFull={(s, load) => setAsk({ kind: "full-pick", section: s, load })}
            beside={<FieldBox form={form} rule="house" />}
          />
        );
      case "parents":
        return <GuardiansCard form={form} mode="edit" />;
      case "address":
        return <AddressFields form={form} />;
      case "previous":
        return <PreviousSchoolFields form={form} />;
      case "ids":
        return <IdFields form={form} />;
      case "own":
        return <CustomFields form={form} />;
      case "more":
        return (
          <div className={FORM_GRID}>
            {MORE_BOXES.map((rule) => (
              <FieldBox key={rule} form={form} rule={rule} />
            ))}
          </div>
        );
      case "fees":
        return (
          <div className="space-y-5">
            <div className="grid gap-x-8 gap-y-3 rounded-xl bg-background px-4 py-3 sm:grid-cols-2">
              {STUDENT_MARKS.map((m) => (
                <TickBox key={m.id} form={form} rule={m.field} />
              ))}
            </div>
            <ConcessionBlock studentId={student.id} />
            <SchoolBusCard form={form} index={0} always />
            <StaffWardCard form={form} index={0} />
          </div>
        );
    }
  })();

  return (
    <>
      <AppModal
        title={`Edit ${SECTION_TITLES[section].toLowerCase()}`}
        icon={Pencil}
        size="lg"
        wide
        busy={saving}
        asks={false}
        onClose={close}
        footer={
          <>
            <Button type="button" variant="outline" disabled={saving} onClick={close}>
              Cancel
            </Button>
            {/* Never dim (2026-12-27, owner): Save with nothing changed just closes the window (a concession is saved by its own window). */}
            <Button type="submit" form={FORM_ID} loading={saving}>
              {!saving && <Save className="size-4" aria-hidden />}
              Save
            </Button>
          </>
        }
      >
        <form
          id={FORM_ID}
          onSubmit={submit}
          noValidate
          className="space-y-4"
          onPointerDownCapture={() => (usedByHand.current = true)}
          onKeyDownCapture={() => (usedByHand.current = true)}
        >
          {formError && <ModalError message={formError} />}
          <FieldHighlight.Provider value={pointedAt}>
            <BoxedControls>
              <PlainSections.Provider value>{body}</PlainSections.Provider>
            </BoxedControls>
          </FieldHighlight.Provider>
        </form>
      </AppModal>

      {/* The cross, Cancel, Escape and a click outside ask through `close`; the browser's Back is asked here. */}
      <LeaveGuard when={form.dirty} />
      {ask?.kind === "leave" && <DiscardDialog onStay={() => setAsk(null)} onDiscard={onClose} />}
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
            {ask.load.enrolled} of {ask.load.capacity} seats are taken. The student can still move here; it will have more students than its seats.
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
