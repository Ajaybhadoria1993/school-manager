import { useId, useState } from "react";
import { Button } from "@heroui/react";
import { Plus, Target } from "lucide-react";
import { MAX_CHAPTER_NAME } from "../../constants/classwork";
import type { TargetLine, TargetWhen } from "../../types";
import { bySyllabus, chaptersOf, formOf, formProblems, inputOf, WHEN_OPTIONS, type TargetForm, type TargetInput } from "../../utils/targets";
import { useSave } from "../classes/useSave";
import { AppModal, CancelButton, ModalError } from "../ui/AppModal";
import { Badge } from "../ui/Badge";
import { Button as OutlineButton } from "../ui/Button";
import { ChipPicker } from "../ui/ChipPicker";
import { DateBox } from "../ui/DateBox";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";

/**
 * One target, new or saved (2026-12-30, the owner): from which chapter to which, the date and when. How many chapters the subject has, and the
 * names of the ones chosen, come from its syllabus; only a chapter the syllabus does not name can be named here.
 */
export function TargetDialog({ subject, syllabus, total, line, onSave, onClose }: { subject: string; syllabus?: string[]; total: number; line?: TargetLine; onSave: (input: TargetInput) => Promise<unknown>; onClose: () => void }) {
  const id = useId();
  const [form, setForm] = useState<TargetForm>(() => formOf(line));
  const [tried, setTried] = useState(false);
  // Closed until wanted: a box for each of many chapters would push the date far down.
  const [naming, setNaming] = useState(!!line?.names);
  const { busy, error, run } = useSave(onClose);
  const set = (patch: Partial<TargetForm>) => setForm((now) => ({ ...now, ...patch }));
  const problems = formProblems(form);
  const wrong = tried ? problems : {};
  const { known, unnamed } = bySyllabus(chaptersOf(form), syllabus);

  function save() {
    setTried(true);
    const first = Object.keys(problems)[0];
    if (first) document.getElementById(`${id}-${first}`)?.focus();
    else void run(() => onSave(inputOf(form, line?.id)));
  }

  const chapterBox = (key: "from" | "to", label: string) => (
    <Field id={`${id}-${key}`} label={label} error={wrong[key]}>
      <Input id={`${id}-${key}`} inputMode="numeric" maxLength={2} aria-invalid={!!wrong[key]} value={form[key]} onChange={(e) => set({ [key]: e.target.value.replace(/\D/g, "") })} />
    </Field>
  );

  return (
    <AppModal
      title={line ? "Edit target" : "Add target"}
      icon={Target}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} disabled={busy} />
          <Button variant="primary" isPending={busy} onPress={save}>
            Save target
          </Button>
        </>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-foreground">{subject}</p>
        {total > 0 && <Badge tone="primary">{`Total chapters: ${total}`}</Badge>}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {chapterBox("from", "From chapter")}
        {chapterBox("to", "To chapter")}
      </div>
      {known.length > 0 && (
        <ul aria-label="Chapters of this target" className="max-h-40 space-y-0.5 overflow-y-auto rounded-xl border border-border bg-surface-muted/60 px-3 py-2 text-sm text-foreground">
          {known.map((name) => (
            <li key={name} className="wrap-anywhere">
              {name}
            </li>
          ))}
        </ul>
      )}
      {unnamed.length > 0 && !naming && (
        <OutlineButton type="button" variant="outline" size="sm" onClick={() => setNaming(true)}>
          <Plus className="size-4" aria-hidden />
          Chapter names (optional)
        </OutlineButton>
      )}
      {unnamed.length > 0 && naming && (
        <fieldset className="space-y-2">
          <legend className="mb-1.5 text-body-label">
            Chapter names <span className="font-normal text-foreground-muted">(optional)</span>
          </legend>
          {unnamed.map((n) => (
            <div key={n} className="flex items-center gap-2">
              <span className="w-7 shrink-0 text-right text-sm font-semibold text-foreground-muted" aria-hidden>
                {n}.
              </span>
              <Input aria-label={`Name of chapter ${n}`} maxLength={MAX_CHAPTER_NAME} value={form.names[n] ?? ""} onChange={(e) => set({ names: { ...form.names, [n]: e.target.value } })} />
            </div>
          ))}
        </fieldset>
      )}
      <Field id={`${id}-by`} label="Target date" error={wrong.by}>
        <DateBox id={`${id}-by`} label="Target date" value={form.by} invalid={!!wrong.by} onChange={(by) => set({ by })} />
      </Field>
      <Field id={`${id}-when`} label="When" error={wrong.when}>
        <div id={`${id}-when`} tabIndex={-1} className="outline-none">
          <ChipPicker label="When" small value={form.when} options={WHEN_OPTIONS} onChange={(v) => set({ when: v as TargetWhen })} />
        </div>
      </Field>
      <ModalError message={error?.message ?? null} />
    </AppModal>
  );
}
