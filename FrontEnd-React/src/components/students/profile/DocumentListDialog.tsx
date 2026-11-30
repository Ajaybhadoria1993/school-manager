import { useState } from "react";
import { ListChecks, Plus, Trash2 } from "lucide-react";
import { Button as HeroButton } from "@heroui/react";
import { useGetDocumentListQuery, useSaveDocumentListMutation } from "../../../redux/api/studentsApi";
import type { DocumentKind } from "../../../types";
import { getApiError } from "../../../utils/apiErrors";
import { AppModal, ModalError } from "../../ui/AppModal";
import { Button } from "../../ui/Button";
import { Input } from "../../ui/Input";
import { Skeleton } from "../../ui/Skeleton";
import { useToast } from "../../ui/toast-context";

const WHO: Record<DocumentKind["applies"], string> = { all: "", classOne: "Class 1 and above", reserved: "SC / ST / OBC only" };

/** A key for a document of the school's own: `d_` and letters, never repeated. */
const newKey = () => `d_${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

/** The school's list of admission documents: the usual ones switched on or off, its own added or taken off. Saved with one button. */
export function DocumentListDialog({ onClose }: { onClose: () => void }) {
  const res = useGetDocumentListQuery();
  const [save, saving] = useSaveDocumentListMutation();
  const { push } = useToast();
  // null until the person changes something: until then the school's list as read.
  const [changed, setChanged] = useState<DocumentKind[] | null>(null);
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const items = changed ?? res.data?.data.items;

  const change = (next: DocumentKind[]) => {
    setChanged(next);
    setProblem(null);
  };

  function add() {
    if (!items) return;
    const label = name.trim().replace(/\s+/g, " ");
    if (label.length < 2) return setProblem("Name the document.");
    if (items.some((d) => d.label.toLowerCase() === label.toLowerCase())) return setProblem(`There is already a document called "${label}".`);
    change([...items, { key: newKey(), label, on: true, custom: true, applies: "all" }]);
    setName("");
  }

  async function submit() {
    if (!items) return;
    try {
      await save({ items: items.map(({ key, label, on }) => ({ key, label, on })) }).unwrap();
      push("success", "Documents list saved");
      onClose();
    } catch (err) {
      setProblem(getApiError(err)?.message ?? "Could not save the list.");
    }
  }

  return (
    <AppModal
      title="Documents list"
      icon={ListChecks}
      size="lg"
      busy={saving.isLoading}
      onClose={onClose}
      footer={
        <>
          <HeroButton variant="secondary" onPress={onClose} isDisabled={saving.isLoading}>
            Cancel
          </HeroButton>
          <HeroButton variant="primary" isPending={saving.isLoading} isDisabled={!items} onPress={() => void submit()}>
            Save
          </HeroButton>
        </>
      }
    >
      <p className="text-sm text-foreground-muted">The documents your school asks for, from every student. A file already received stays even when its document is switched off.</p>
      {!items ? (
        res.error ? (
          <ModalError message={getApiError(res.error)?.message ?? "Could not read the list."} />
        ) : (
          <Skeleton className="h-48 rounded-xl" />
        )
      ) : (
        <div className="space-y-3">
          <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-xl border border-border">
            {items.map((d) => (
              <li key={d.key} className="flex items-center gap-3 px-3.5 py-2.5">
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                  <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={d.on} onChange={() => change(items.map((x) => (x.key === d.key ? { ...x, on: !x.on } : x)))} />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{d.label}</span>
                </label>
                {WHO[d.applies] && <span className="shrink-0 text-xs text-foreground-muted">{WHO[d.applies]}</span>}
                {d.custom && (
                  <button type="button" aria-label={`Take ${d.label} off the list`} className="text-foreground-muted hover:text-danger" onClick={() => change(items.filter((x) => x.key !== d.key))}>
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <Input
                aria-label="Name of a new document"
                maxLength={60}
                placeholder="Add your own, for example Samagra card"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setProblem(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    add();
                  }
                }}
              />
            </div>
            <Button type="button" variant="outline" onClick={add}>
              <Plus className="size-4" aria-hidden />
              Add
            </Button>
          </div>
        </div>
      )}
      <ModalError message={problem} />
    </AppModal>
  );
}
