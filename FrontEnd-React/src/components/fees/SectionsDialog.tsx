import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, LayoutList, Plus, Trash2 } from "lucide-react";
import { KIND_WORDS, SECTION_KINDS } from "../../constants/fees";
import { useSaveFeeSectionsMutation } from "../../redux/api/feesApi";
import type { FeeSection } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { fieldErrorsOf } from "../../utils/fees";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { useToast } from "../ui/toast-context";

interface Row {
  key: number;
  id?: string;
  name: string;
  kind: FeeSection["kind"];
}

/**
 * The sections of the fee structure page, for the whole school: rename one, add one of a kind (a section of its own for activities, say), move
 * one up or down, remove one. A section that holds fees cannot be removed (the server says which classes). One button saves.
 */
export function SectionsDialog({ sections, onClose }: { sections: FeeSection[]; onClose: () => void }) {
  const nextKey = useRef(0);
  const [rows, setRows] = useState<Row[]>(() => sections.map((s) => ({ key: nextKey.current++, id: s.id, name: s.name, kind: s.kind })));
  const [newKind, setNewKind] = useState<FeeSection["kind"]>("yearly");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [save, saving] = useSaveFeeSectionsMutation();
  const { push } = useToast();
  const hasPlan = rows.some((r) => r.kind === "plan");
  const kinds = SECTION_KINDS.filter((k) => k.value !== "plan" || !hasPlan);

  const set = (key: number, name: string) => setRows((all) => all.map((r) => (r.key === key ? { ...r, name } : r)));
  const move = (index: number, by: number) =>
    setRows((all) => {
      const next = [...all];
      [next[index], next[index + by]] = [next[index + by], next[index]];
      return next;
    });

  async function submit() {
    setProblem(null);
    const local: Record<string, string> = {};
    const seen = new Set<string>();
    rows.forEach((r, i) => {
      const name = r.name.trim().replace(/\s+/g, " ");
      if (!name) local[`sections.${i}.name`] = "Enter the name of the section";
      else if (seen.has(name.toLowerCase())) local[`sections.${i}.name`] = "Two sections have this name";
      seen.add(name.toLowerCase());
    });
    if (!rows.some((r) => r.kind !== "plan")) local.sections = "Keep at least one section for fees";
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    try {
      await save(rows.map((r) => ({ ...(r.id ? { id: r.id } : {}), name: r.name.trim(), kind: r.kind }))).unwrap();
      push("success", "Sections saved");
      onClose();
    } catch (err) {
      const server = fieldErrorsOf(err, getApiError);
      setErrors(server);
      setProblem(Object.keys(server).length > 0 ? null : (getApiError(err)?.message ?? "Could not save. Please try again."));
    }
  }

  return (
    <AppModal
      title="Edit sections"
      icon={LayoutList}
      size="lg"
      busy={saving.isLoading}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving.isLoading}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={saving.isLoading}>
            Save sections
          </Button>
        </>
      }
    >
      <ol className="space-y-2">
        {rows.map((r, i) => (
          <li key={r.key} className="rounded-xl border border-border p-3">
            <div className="flex items-center gap-2">
              <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary-deep">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <Input aria-label={`Name of section ${i + 1}`} value={r.name} maxLength={40} aria-invalid={!!errors[`sections.${i}.name`]} onChange={(e) => set(r.key, e.target.value)} />
              </div>
              <Button variant="ghost" size="sm" aria-label={`Move ${r.name || `section ${i + 1}`} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                <ArrowUp className="size-4" aria-hidden />
              </Button>
              <Button variant="ghost" size="sm" aria-label={`Move ${r.name || `section ${i + 1}`} down`} disabled={i === rows.length - 1} onClick={() => move(i, 1)}>
                <ArrowDown className="size-4" aria-hidden />
              </Button>
              <Button variant="ghost" size="sm" aria-label={`Remove ${r.name || `section ${i + 1}`}`} onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}>
                <Trash2 className="size-4" aria-hidden />
              </Button>
            </div>
            <p className="mt-1 pl-9 text-xs text-foreground-muted">{KIND_WORDS[r.kind]}</p>
            {errors[`sections.${i}.name`] && (
              <p role="alert" className="mt-1 pl-9 text-xs font-medium text-danger">
                {errors[`sections.${i}.name`]}
              </p>
            )}
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-muted p-3">
        <div className="w-56">
          <Select aria-label="Kind of the new section" value={newKind} options={kinds} onChange={(v) => setNewKind(v as FeeSection["kind"])} />
        </div>
        <Button
          variant="outline"
          disabled={rows.length >= 12}
          onClick={() => {
            const label = SECTION_KINDS.find((k) => k.value === newKind)!.label;
            setRows((all) => [...all, { key: nextKey.current++, name: all.some((x) => x.name.toLowerCase() === label.toLowerCase()) ? "" : label, kind: newKind }]);
            if (newKind === "plan") setNewKind("yearly");
          }}
        >
          <Plus className="size-4" aria-hidden />
          Add section
        </Button>
      </div>
      {errors.sections && (
        <p role="alert" className="text-xs font-medium text-danger">
          {errors.sections}
        </p>
      )}
      <ModalError message={problem} />
    </AppModal>
  );
}
