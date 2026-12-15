import { FolderTree } from "lucide-react";
import type { Placement, StepDef } from "../../../constants/studentFields";
import type { StudentForm } from "../../../hooks/useStudentForm";
import { stepName } from "../../../utils/placement";
import type { AcademicStructure, ClassItem, SectionItem, SectionLoad, StudentCapacity } from "../../../types";
import { AddressFields } from "./AddressFields";
import { AdmissionCard } from "./AdmissionCard";
import { FormSection } from "./FormSection";
import { GuardiansCard } from "./GuardiansCard";
import { PlacedFields } from "./PlacedFields";
import { PlacementFields } from "./PlacementFields";
import { PreviousSchoolFields } from "./RecordsFields";
import { SchoolBusCard } from "./SchoolBusCard";
import { StaffWardCard } from "./StaffWardCard";
import { StudentFields } from "./StudentFields";

/**
 * What one step of Add student shows, card by card: Personal info (the student, the address), Academic (class and section, the
 * admission date, the previous school), Parents, and every other step (More details, a step the school added) its placed details.
 * Each step ends with the details the school placed in it. The admission page and the preview on Manage fields draw their steps with
 * this one component, so the preview is the page. Without `structure` (the preview of a school that has no classes yet) the class card
 * is a note.
 */
export function AdmitStepBody({
  form,
  stepKey,
  placements,
  steps,
  structure,
  capacity,
  onPickFull,
  onFullClass,
  raisedTo,
  onAddField,
  canAddStream,
}: {
  form: StudentForm;
  stepKey: string;
  placements: readonly Placement[];
  steps: readonly StepDef[];
  structure?: AcademicStructure;
  capacity?: StudentCapacity;
  /** A full section was pressed: the page asks first. */
  onPickFull?: (section: SectionItem, load: SectionLoad) => void;
  /** The class that was picked has no sections and no seat left: the page asks what to do (add seats, or make sections). */
  onFullClass?: (klass: ClassItem, enrolled: number, capacity: number) => void;
  /** The seats the picked place will be raised to when the student is admitted (the person said so), if any. */
  raisedTo?: number | null;
  /** Adds "Add your own field" to the steps after Parents: the page says which step the button is on. */
  onAddField?: (step: string) => void;
  /** A stream of Class 11 or 12 the school lacks can be added from the class box. */
  canAddStream?: boolean;
}) {
  if (stepKey === "academic") {
    return (
      <>
        {structure ? (
          <PlacementFields form={form} structure={structure} capacity={capacity} index={0} onPickFull={onPickFull ?? (() => {})} onFullClass={onFullClass} raisedTo={raisedTo} pickOnlySection="always" canAddStream={canAddStream} />
        ) : (
          <FormSection index={0} icon={FolderTree} title="Class and section">
            <p className="text-sm text-foreground-muted">Your classes and sections are shown here once they are set up on the Classes page.</p>
          </FormSection>
        )}
        <AdmissionCard form={form} index={1} />
        <PreviousSchoolFields form={form} index={2} />
        <SchoolBusCard form={form} index={3} />
        <PlacedFields form={form} step="academic" placements={placements} index={4} />
      </>
    );
  }
  if (stepKey === "personal") {
    return (
      <>
        <StudentFields form={form} mode="admit" index={0} admissionDate={false} extras={false} />
        <AddressFields form={form} index={1} />
        <PlacedFields form={form} step="personal" placements={placements} index={2} />
      </>
    );
  }
  if (stepKey === "parents") {
    return (
      <>
        <GuardiansCard form={form} mode="admit" index={0} />
        <StaffWardCard form={form} index={1} />
        <PlacedFields form={form} step="parents" placements={placements} index={2} />
      </>
    );
  }
  return <PlacedFields form={form} step={stepKey} placements={placements} title={stepName(stepKey, steps)} index={0} onAddField={onAddField ? () => onAddField(stepKey) : undefined} />;
}
