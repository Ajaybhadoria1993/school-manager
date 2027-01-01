import { useContext } from "react";
import { AdmissionPhotosContext } from "../../../hooks/useAdmissionPhotos";
import { FacePhotoPicker } from "../../documents/FacePhotoPicker";
import { ParentAvatar } from "../../teachers/AdultAvatar";
import { AtSign, BriefcaseBusiness, Loader2, Phone, Smartphone, Star, Trash2, UserRoundCheck, UserRoundPlus } from "lucide-react";
import { PARENT_RELATIONS, PRIMARY_MEANS, RELATIONS } from "../../../constants/students";
import { fieldId, type StudentForm } from "../../../hooks/useStudentForm";
import { cn } from "../../../utils/helpers";
import { answeredElsewhere, childrenOf, formatMobile, keepsDetails, numberTaken, ownDetails, placeLabel, takenRelations } from "../../../utils/students";
import { isIndianMobile } from "../../../utils/validators";
import type { Relation } from "../../../types";
import { ChipPicker } from "../../ui/ChipPicker";
import { Field } from "../../ui/Field";
import { InfoTip, TipButton } from "../../ui/Hint";
import { asks, mayLeave, modeOf } from "../../../utils/fieldRules";
import { Input } from "../../ui/Input";
import { Select } from "../../ui/Select";
import { FORM_GRID } from "./formGrid";
import { StudentAvatar } from "../StudentAvatar";
import { FamilyRelationSelect } from "../FamilyRelationSelect";
import { StudentTags } from "../StudentTags";

/**
 * One parent or guardian: Full name, Relation, Mobile number, Another number, Occupation, Email, all there from the start. On the
 * admission form, when 10 valid digits are typed in the mobile box the school's guardians are searched once (POST
 * /students/guardians/lookup). A parent the school already has is shown with their children in place of the boxes. A relative's
 * child gets the boxes filled with the parent's saved details: the number is shared, but this child keeps its own father or mother
 * (what differs is saved for this child only). A parent with no child yet is "used as is" or "updated". A number changed again gives
 * back what was typed. On a student's page the boxes change this child's own details when the parent has other children.
 */
export function GuardianFields({
  form,
  index,
  mode,
  canRemove,
}: {
  form: StudentForm;
  index: number;
  mode: "admit" | "edit";
  canRemove: boolean;
}) {
  const g = form.values.guardians[index];
  // Add student: the parent's photo is chosen here and saved once the child is admitted (none on a student's page: it has its own).
  const photos = useContext(AdmissionPhotosContext);
  const newPhotos = mode === "admit" ? photos : null;
  const at = (field: string) => `guardians.${index}.${field}`;
  const state = form.lookups[g.key];
  const complete = isIndianMobile(g.mobile);
  // A parent the school has, kept as they are, needs no boxes (but the relation to this child).
  const keeps = keepsDetails(form.values.guardians, index);
  // A relative's child: the boxes hold the shared parent, to be changed for this child alone.
  const own = ownDetails(form.values.guardians, index);
  // A parent with a child here: this child must be a relative of that child, or the number is not taken.
  const asksSibling = mode === "admit" && !!g.match?.children.length && !answeredElsewhere(form.values.guardians, index);
  const question = g.match ? `Is this child related to ${childrenOf(g.match)}?` : "";
  const asked = !g.match && complete && g.lookedUp === g.mobile && state !== "checking";
  const title = g.match && !own ? g.match.name : g.name.trim() || (g.relation ? `${g.relation}` : `Guardian ${index + 1}`);

  return (
    <div
      className={cn(
        "rounded-2xl border p-4 transition-colors sm:p-5",
        g.isPrimary ? "border-2 border-primary! bg-primary-soft/40 shadow-card ring-4 ring-primary/10" : "border-border bg-background/60"
      )}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {newPhotos ? (
          <FacePhotoPicker name={title} drawn={<ParentAvatar relation={g.relation} />} photo={newPhotos.previewOf(g.key)} onPick={(picture, fileName) => newPhotos.pick(g.key, picture, fileName)} onRemove={() => newPhotos.remove(g.key)} />
        ) : (
          <StudentAvatar name={title} seed={g.mobile || g.key} size="sm" />
        )}
        <p className="min-w-0 flex-1 truncate text-sm font-bold text-foreground">{title}</p>
        {g.isPrimary ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-bold text-white">
            <Star className="size-3" aria-hidden />
            Primary contact
          </span>
        ) : (
          // A parent not saved yet on a student's page is added first; a saved one can be made the primary contact.
          (mode === "admit" || g.id) && (
            <button
              type="button"
              onClick={() => form.makePrimary(index)}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] font-bold text-foreground-muted transition-colors hover:border-primary/40 hover:text-primary-deep"
            >
              <Star className="size-3" aria-hidden />
              Make primary
            </button>
          )
        )}
        <InfoTip label="What is the primary contact?">
          The parent the school calls first. Their mobile number is required, and only that number signs in to the parent app.
        </InfoTip>
        {canRemove && <TipButton label="Remove this guardian" icon={Trash2} danger onPress={() => form.removeGuardian(index)} />}
      </div>

      <div className={cn("mt-4", FORM_GRID)}>
        {!keeps && (
          <Field id={fieldId(at("name"))} label="Full name" optional={mode === "admit" && mayLeave(form.rules, "guardianName")} error={form.errorOf(at("name"))}>
            <Input {...form.bind(at("name"))} maxLength={80} autoComplete="off" placeholder="For example Ravi Verma" />
          </Field>
        )}

        <Field id={fieldId(at("relation"))} label={mode === "edit" ? "Relation to this student" : "Relation"} error={form.errorOf(at("relation"))}>
          {mode === "edit" && g.id ? (
            // A saved parent's relation does not change (a child's father stays the father): shown as a box that cannot be typed in. A place for a parent
            // not added yet (a student who came with none) lets the relation be chosen, like the admission page does.
            <p
              id={fieldId(at("relation"))}
              tabIndex={-1}
              aria-readonly="true"
              className="flex h-12 items-center rounded-xl border border-border bg-surface-muted px-3.5 text-sm font-semibold text-foreground-muted outline-none"
            >
              {g.relation}
            </p>
          ) : (
            <Select
              id={fieldId(at("relation"))}
              value={g.relation}
              // A school that needs both parents (father and mother) is offered those two only; otherwise Guardian and Other too.
              options={modeOf(form.rules, "secondParent") === "required" ? PARENT_RELATIONS : RELATIONS}
              // A child has one father and one mother: the one another guardian already is cannot be chosen again.
              disabledValues={[...takenRelations(form.values.guardians, index)]}
              placeholder="Select relation"
              invalid={!!form.errorOf(at("relation"))}
              onChange={(r) => form.setRelation(index, r as Relation)}
            />
          )}
        </Field>

        <Field
          id={fieldId(at("mobile"))}
          label="Mobile number"
          optional={mode === "admit" ? !(g.isPrimary && !mayLeave(form.rules, "guardianMobile")) : !g.isPrimary}
          error={asksSibling && g.sibling === false ? numberTaken(g.match!) : form.errorOf(at("mobile"))}
          // What Primary means, right under the number it is about, highlighted with a phone (2026-12-27, owner); it moves with the primary contact.
          hint={
            g.isPrimary ? (
              <span className="inline-flex items-center gap-1.5 rounded-md bg-primary-soft px-2.5 py-1.5 font-semibold text-primary-deep ring-1 ring-primary/25">
                <Smartphone className="size-3.5 shrink-0" aria-hidden />
                {PRIMARY_MEANS}
              </span>
            ) : undefined
          }
        >
          <Input
            {...form.bind(at("mobile"))}
            onChange={(e) => form.setMobile(index, e.target.value)}
            icon={Phone}
            prefix="+91"
            type="tel"
            inputMode="numeric"
            autoComplete="off"
            maxLength={10}
            placeholder="98765 43210"
          />
        </Field>

        {!keeps && (
          <>
            <Field id={fieldId(at("alternateMobile"))} label="Another number" optional error={form.errorOf(at("alternateMobile"))}>
              <Input
                {...form.bind(at("alternateMobile"))}
                onChange={(e) => form.setGuardian(index, { alternateMobile: e.target.value.replace(/\D/g, "").slice(0, 10) })}
                icon={Phone}
                prefix="+91"
                type="tel"
                inputMode="numeric"
                maxLength={10}
              />
            </Field>
            {asks(form.rules, "guardianOccupation") && (
              <Field id={fieldId(at("occupation"))} label="Occupation" optional={mayLeave(form.rules, "guardianOccupation")} error={form.errorOf(at("occupation"))}>
                <Input {...form.bind(at("occupation"))} icon={BriefcaseBusiness} maxLength={60} placeholder="Farmer, teacher, business..." />
              </Field>
            )}
            <Field id={fieldId(at("email"))} label="Email" optional error={form.errorOf(at("email"))}>
              <Input {...form.bind(at("email"))} icon={AtSign} type="email" maxLength={254} autoComplete="off" />
            </Field>
          </>
        )}
      </div>

      {mode === "admit" && (
        <div aria-live="polite" className={cn("text-xs", (state || asked) && "mt-3")}>
          {state === "checking" ? (
            <p className="inline-flex items-center gap-1.5 font-semibold text-foreground-muted">
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
              Checking whether this parent is already in your school...
            </p>
          ) : state === "failed" ? (
            <p className="font-semibold text-warning">Could not check this number just now. It is checked again when you press Admit.</p>
          ) : asked ? (
            <p className="inline-flex items-center gap-1.5 font-semibold text-success">
              <UserRoundPlus className="size-3.5" aria-hidden />
              New to your school: they are added with the details above.
            </p>
          ) : null}
        </div>
      )}

      {g.match && (
        <div className="pop-in mt-3 rounded-xl border border-emerald-300/60 bg-success-soft/60 p-4">
          <p className="flex items-center gap-2 text-sm font-bold text-foreground">
            <UserRoundCheck className="size-4 text-success" aria-hidden />
            {g.match.name} is already in your school
          </p>
          <p className="mt-0.5 text-xs text-foreground-muted">
            {formatMobile(g.match.mobile)}
            {g.match.children.length > 0 ? ` · ${g.match.children.length === 1 ? "child" : "children"}:` : " · no children linked yet"}
          </p>
          {g.match.children.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={`Children of ${g.match.name}`}>
              {g.match.children.map((c) => (
                <li key={c.id} className="rounded-lg bg-surface px-2.5 py-1 text-xs font-semibold text-foreground ring-1 ring-inset ring-border">
                  {c.name}<StudentTags id={c.id} />
                  {c.inactive ? " (inactive)" : ""} <span className="text-foreground-muted">({placeLabel(c.className ? { className: c.className, sectionName: c.sectionName, sectionCount: c.sectionCount } : null)})</span>
                </li>
              ))}
            </ul>
          )}
          {asksSibling && (
            <div className="mt-3">
              <p className="mb-1.5 text-sm font-semibold text-foreground">{question}</p>
              <ChipPicker
                label={question}
                value={g.sibling === undefined ? "" : g.sibling ? "yes" : "no"}
                options={[
                  { value: "yes", label: "Yes", tone: "success" },
                  { value: "no", label: "No" },
                ]}
                onChange={(v) => form.setGuardian(index, v === "yes" ? { sibling: true } : { sibling: false, choice: "use", familyRelation: undefined })}
              />
              {g.sibling && (
                <div className="mt-3 max-w-xs">
                  <Field id={fieldId(at("familyRelation"))} label="Relation with them" error={form.errorOf(at("familyRelation"))}>
                    <FamilyRelationSelect id={fieldId(at("familyRelation"))} value={g.familyRelation ?? ""} onChange={(v) => form.setGuardian(index, { familyRelation: v })} />
                  </Field>
                </div>
              )}
            </div>
          )}
          {!own && !asksSibling && (
            <div className="mt-3">
              <ChipPicker
                label={`What to do with ${g.match.name}`}
                value={g.choice}
                options={[
                  { value: "use", label: "Use as is", icon: UserRoundCheck, tone: "success" },
                  { value: "update", label: "Update details", icon: BriefcaseBusiness },
                ]}
                onChange={(choice) => form.setGuardian(index, { choice: choice as "use" | "update" })}
              />
              <p className="mt-1.5 text-xs text-foreground-muted">
                {keeps
                  ? "This child is linked to the same parent; their saved details are not changed."
                  : "The boxes above hold their saved details: a change is saved for this parent."}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
