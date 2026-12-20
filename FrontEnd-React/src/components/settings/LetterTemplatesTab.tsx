import { useRef, useState } from "react";
import { Check, FilePen, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { LETTER_NAMES, MAX_LETTER_BODY, MAX_TEMPLATE_NAME } from "../../constants/letters";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import {
  useAddLetterTemplateMutation,
  useGetLetterTemplatesQuery,
  useRemoveLetterTemplateMutation,
  useSaveLetterTemplateMutation,
  useSelectLetterTemplateMutation,
} from "../../redux/api/lettersApi";
import type { LetterKind, LetterTemplate } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";
import { ConfirmModal } from "../classes/ConfirmModal";
import { AppModal, ModalError } from "../ui/AppModal";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Field } from "../ui/Field";
import { Input, Textarea } from "../ui/Input";
import { PageTabs } from "../ui/PageTabs";
import { Skeleton } from "../ui/Skeleton";
import { TabPanel } from "../ui/TabPanel";
import { useToast } from "../ui/toast-context";

const KINDS: LetterKind[] = ["joining", "experience"];

/**
 * Settings > Letter templates (docs/letters.md): the wording of the joining and the experience letter, each kind under its own tab. The one "In use" is
 * what the Letters page starts a letter from. Every school has two ready ones of each kind; it can rewrite them (and bring the ready wording back) and
 * add its own. The words in curly brackets are filled for each person.
 */
export function LetterTemplatesTab() {
  const res = useGetLetterTemplatesQuery(undefined, { refetchOnMountOrArgChange: true });
  // A year that is over is only looked at (the server refuses changes too).
  const readOnly = useReadOnlyYear();
  const [kind, setKind] = useState<LetterKind>("joining");
  const [editing, setEditing] = useState<LetterTemplate | "new" | null>(null);
  const [removing, setRemoving] = useState<LetterTemplate | null>(null);
  const [select, selecting] = useSelectLetterTemplateMutation();
  const [remove] = useRemoveLetterTemplateMutation();
  const { push } = useToast();
  const data = res.data?.data;

  async function use(t: LetterTemplate) {
    try {
      await select(t.key).unwrap();
      push("success", `${t.name} is used now`);
    } catch (err) {
      push("error", getApiError(err)?.message ?? "Could not select the template. Please try again.");
    }
  }

  /** Throws when the server says no: the "are you sure" window shows why. */
  async function confirmRemove(t: LetterTemplate) {
    await remove(t.key).unwrap();
    push("success", t.ready ? "The ready wording is back" : `${t.name} removed`);
  }

  if (res.isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  if (!data) {
    return (
      <Card className="flex flex-col items-center gap-3 py-10 text-center">
        <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the templates."}</p>
        <Button variant="outline" onClick={() => res.refetch()}>
          Try again
        </Button>
      </Card>
    );
  }

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageTabs label="Which letter" value={kind} onChange={setKind} tabs={KINDS.map((k) => ({ id: k, label: LETTER_NAMES[k] }))} />
        {!readOnly && (
          <Button onClick={() => setEditing("new")}>
            <Plus className="size-4" aria-hidden />
            Add template
          </Button>
        )}
      </div>
      <TabPanel tab={kind}>
        <ul aria-label={`${LETTER_NAMES[kind]} templates`} className="grid items-start gap-5 xl:grid-cols-2">
          {data.templates
            .filter((t) => t.kind === kind)
            .map((t) => (
              <li key={t.key}>
                <Card className={cn("space-y-3 p-4 sm:p-5", t.selected && "ring-2 ring-primary")}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                      <FilePen className="size-4" aria-hidden />
                    </span>
                    <h3 className="mr-1 font-bold text-foreground">{t.name}</h3>
                    {t.selected && <Badge tone="primary">In use</Badge>}
                    {!readOnly && (
                      <div className="ml-auto flex flex-wrap items-center gap-1.5">
                        {!t.selected && (
                          <Button variant="secondary" size="sm" aria-label={`Use ${t.name}`} disabled={selecting.isLoading} onClick={() => void use(t)}>
                            <Check className="size-4" aria-hidden />
                            Use this
                          </Button>
                        )}
                        <Button variant="ghost" size="sm" aria-label={`Edit ${t.name}`} onClick={() => setEditing(t)}>
                          <Pencil className="size-4" aria-hidden />
                          Edit
                        </Button>
                        {(!t.ready || t.changed) && (
                          <Button variant="ghost" size="sm" aria-label={t.ready ? `Bring back the ready wording of ${t.name}` : `Remove ${t.name}`} onClick={() => setRemoving(t)}>
                            {t.ready ? <RotateCcw className="size-4" aria-hidden /> : <Trash2 className="size-4" aria-hidden />}
                            {t.ready ? "Ready wording" : "Remove"}
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                  {/* The clamp is on the text, the padding on the box: otherwise a fifth line peeks out under the padding. */}
                  <div className="rounded-lg bg-surface-muted/60 px-3 py-2">
                    <p className="line-clamp-4 whitespace-pre-wrap text-sm text-foreground-secondary">{t.body}</p>
                  </div>
                </Card>
              </li>
            ))}
        </ul>
      </TabPanel>

      {editing && <TemplateDialog kind={editing === "new" ? kind : editing.kind} template={editing === "new" ? null : editing} words={data.placeholders[editing === "new" ? kind : editing.kind]} onClose={() => setEditing(null)} />}
      {removing && (
        <ConfirmModal
          title={removing.ready ? "Bring back the ready wording?" : `Remove ${removing.name}?`}
          icon={removing.ready ? RotateCcw : Trash2}
          confirmLabel={removing.ready ? "Bring it back" : "Remove"}
          onClose={() => setRemoving(null)}
          onConfirm={() => confirmRemove(removing)}
        >
          <p>{removing.ready ? "Your changes to this template are lost." : "Letters already made keep their words."}</p>
        </ConfirmModal>
      )}
    </div>
  );
}

/** Add or rewrite a template. The buttons under the text put a word the app fills where the cursor is. */
function TemplateDialog({ kind, template, words, onClose }: { kind: LetterKind; template: LetterTemplate | null; words: string[]; onClose: () => void }) {
  const [name, setName] = useState(template?.name ?? "");
  const [body, setBody] = useState(template?.body ?? "");
  const [problems, setProblems] = useState<{ name?: string; body?: string }>({});
  const [refused, setRefused] = useState<string | null>(null);
  const [add, adding] = useAddLetterTemplateMutation();
  const [save, saving] = useSaveLetterTemplateMutation();
  const { push } = useToast();
  const box = useRef<HTMLTextAreaElement>(null);
  const busy = adding.isLoading || saving.isLoading;

  function insert(word: string) {
    const el = box.current;
    const from = el?.selectionStart ?? body.length;
    const to = el?.selectionEnd ?? from;
    const text = `{${word}}`;
    setBody(body.slice(0, from) + text + body.slice(to));
    setProblems((p) => ({ ...p, body: undefined }));
    window.requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(from + text.length, from + text.length);
    });
  }

  async function submit() {
    const found = { name: name.trim() ? undefined : "Name the template", body: body.trim() ? undefined : "Write the letter" };
    setProblems(found);
    setRefused(null);
    if (found.name || found.body) return;
    try {
      if (template) await save({ key: template.key, name: name.trim(), body: body.trim() }).unwrap();
      else await add({ kind, name: name.trim(), body: body.trim() }).unwrap();
      push("success", "Template saved");
      onClose();
    } catch (err) {
      const said = getApiError(err);
      const fields = Object.fromEntries((Array.isArray(said?.details) ? (said.details as { path: string; message: string }[]) : []).map((d) => [d.path, d.message]));
      setProblems(fields);
      setRefused(Object.keys(fields).length > 0 ? null : (said?.message ?? "Could not save. Please try again."));
    }
  }

  return (
    <AppModal
      title={template ? `Edit ${template.name}` : `New ${LETTER_NAMES[kind].toLowerCase()} template`}
      icon={FilePen}
      size="lg"
      wide
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={busy}>
            Save
          </Button>
        </>
      }
    >
      <Field id="template-name" label="Name" error={problems.name}>
        <Input id="template-name" value={name} maxLength={MAX_TEMPLATE_NAME} aria-invalid={!!problems.name} onChange={(e) => (setName(e.target.value), setProblems((p) => ({ ...p, name: undefined })))} />
      </Field>
      <Field id="template-body" label="Letter" error={problems.body}>
        <Textarea
          id="template-body"
          ref={box}
          value={body}
          rows={11}
          maxLength={MAX_LETTER_BODY}
          aria-invalid={!!problems.body}
          className="leading-relaxed"
          onChange={(e) => (setBody(e.target.value), setProblems((p) => ({ ...p, body: undefined })))}
        />
      </Field>
      <div role="group" aria-label="Words the app fills" className="flex flex-wrap gap-1.5">
        {words.map((word) => (
          <button
            key={word}
            type="button"
            aria-label={`Insert {${word}}`}
            onClick={() => insert(word)}
            className="h-7 cursor-pointer rounded-md border border-border bg-surface px-2.5 text-xs font-semibold text-foreground-secondary transition-colors hover:border-primary/50 hover:text-primary-deep focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
          >
            {`{${word}}`}
          </button>
        ))}
      </div>
      <ModalError message={refused} />
    </AppModal>
  );
}
