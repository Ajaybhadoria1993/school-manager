import { useCallback, useEffect, useState } from "react";
import { Copy, Download, Palette, Printer, RotateCcw, Save, Trash2 } from "lucide-react";
import { MARKSHEET_BLANK, MARKSHEET_COLORS, MARKSHEET_DEFAULT, MARKSHEET_TEXT_SIZES } from "../../../constants/marksheet";
import {
  useCreateMarksheetTemplateMutation,
  useGetMarksheetQuery,
  useRemoveMarksheetLogoMutation,
  useRemoveMarksheetTemplateMutation,
  useSaveMarksheetLogoMutation,
  useSaveMarksheetLetterheadMutation,
  useSaveMarksheetTemplateMutation,
} from "../../../redux/api/documentsApi";
import type { MarksheetLetterhead, MarksheetPage, MarksheetTemplateBody } from "../../../types";
import { getApiError } from "../../../utils/apiErrors";
import { fieldErrorsOf } from "../../../utils/fees";
import { pdfName } from "../../../utils/downloadPdf";
import { cn } from "../../../utils/helpers";
import { draftOf, letterheadOf, templateOf, type TemplateDraft } from "../../../utils/marksheet";
import { ConfirmModal } from "../../classes/ConfirmModal";
import { PdfPortal } from "../../documents/PdfPortal";
import { PrintPortal } from "../../documents/PrintPortal";
import { MarksheetSheet } from "../../marksheet/MarksheetSheet";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Field } from "../../ui/Field";
import { Input } from "../../ui/Input";
import { PageTabs } from "../../ui/PageTabs";
import { MultiSelect, Select } from "../../ui/Select";
import { Skeleton } from "../../ui/Skeleton";
import { Switch } from "../../ui/Switch";
import { useToast } from "../../ui/toast-context";
import { LayoutCards } from "./LayoutCards";
import { MarksheetEditor } from "./MarksheetEditor";

/** The template on the screen: `baseline` is what it was when it was opened or last saved; `tab` is the tab it is under. */
interface Editing {
  tab: string;
  id: string | null;
  draft: TemplateDraft;
  baseline: TemplateDraft;
}

const editing = (tab: string, id: string | null, body: MarksheetTemplateBody): Editing => ({ tab, id, draft: draftOf(body), baseline: draftOf(body) });
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const NEW = "new";
const FIRST = "first";
const first = () => editing(FIRST, null, MARKSHEET_DEFAULT);

/** The school's own templates (the one it begins with, until it has saved any), then an empty one. */
function tabsOf(page: MarksheetPage) {
  const saved = page.templates.map((t) => ({ id: t.id, label: t.name, open: () => editing(t.id, t.id, t) }));
  const taken = new Set(page.templates.map((t) => t.name.toLowerCase()));
  let name = MARKSHEET_BLANK.name;
  for (let n = 2; taken.has(name.toLowerCase()); n += 1) name = `${MARKSHEET_BLANK.name} ${n}`;
  return [...(saved.length ? saved : [{ id: FIRST, label: MARKSHEET_DEFAULT.name, open: first }]), { id: NEW, label: "+ New", open: () => editing(NEW, null, { ...MARKSHEET_BLANK, name }) }];
}

/** The paper is 794 px wide: it is drawn smaller to fit beside the controls, never under 70% (a narrower screen scrolls it sideways). */
function useFit() {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    if (!box || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(([entry]) => setZoom(Math.max(0.7, Math.min(1, entry.contentRect.width / 794))));
    watch.observe(box);
    return () => watch.disconnect();
  }, [box]);
  return [setBox, zoom] as const;
}

function Designer({ page }: { page: MarksheetPage }) {
  const tabs = tabsOf(page);
  const [current, setCurrent] = useState<Editing>(() => tabs[0].open());
  const [head, setHead] = useState<MarksheetLetterhead>(page.letterhead);
  const [headBaseline, setHeadBaseline] = useState<MarksheetLetterhead>(page.letterhead);
  const [view, setView] = useState<"edit" | "preview">("edit");
  const [design, setDesign] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [leaving, setLeaving] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [printing, setPrinting] = useState(false);
  const printed = useCallback(() => setPrinting(false), []);
  const [create, creating] = useCreateMarksheetTemplateMutation();
  const [save, saving] = useSaveMarksheetTemplateMutation();
  const [saveHead, savingHead] = useSaveMarksheetLetterheadMutation();
  const [remove] = useRemoveMarksheetTemplateMutation();
  const [saveLogo] = useSaveMarksheetLogoMutation();
  const [removeLogo] = useRemoveMarksheetLogoMutation();
  const { push } = useToast();
  const [fitRef, zoom] = useFit();
  const [downloading, setDownloading] = useState(false);
  const downloaded = useCallback(() => setDownloading(false), []);
  const notDownloaded = useCallback(() => push("error", "Could not download the file. Please try again."), [push]);

  const changed = !same(current.draft, current.baseline);
  const headDirty = !same(letterheadOf(head, page.school), letterheadOf(headBaseline, page.school));
  const busy = creating.isLoading || saving.isLoading || savingHead.isLoading;
  /** A format that was never saved can be saved as it is. */
  const canSave = current.id === null || changed || headDirty;

  const open = (tabId: string) => {
    const tab = tabs.find((t) => t.id === tabId) ?? tabs[0];
    setCurrent(tab.open());
    setErrors({});
  };
  /** Moving to another template throws away its changes: asked first. The header and footer are every template's, so they stay. */
  const pick = (tabId: string) => (changed ? setLeaving(tabId) : open(tabId));
  const changeHead = (patch: Partial<MarksheetLetterhead>) => setHead((h) => ({ ...h, ...patch }));
  const change = (patch: Partial<TemplateDraft>) => setCurrent((c) => ({ ...c, draft: { ...c.draft, ...patch } }));

  function reset() {
    setErrors({});
    setHead(headBaseline);
    setCurrent((c) => ({ ...c, draft: c.baseline }));
  }

  /** The same format under another name, for other classes: only what differs is left to change. */
  function copy() {
    const taken = new Set(page.templates.map((t) => t.name.toLowerCase()));
    const base = `${current.draft.name.slice(0, 50)} copy`;
    let name = base;
    for (let n = 2; taken.has(name.toLowerCase()); n += 1) name = `${base} ${n}`;
    const draft = { ...current.draft, name, classIds: [] };
    setCurrent({ tab: NEW, id: null, draft, baseline: draft });
    setErrors({});
  }

  async function boardLogo(file: File | null) {
    try {
      if (file) await saveLogo(file).unwrap();
      else await removeLogo().unwrap();
    } catch (err) {
      push("error", getApiError(err)?.message ?? "Could not save the logo. Please try again.");
    }
  }

  async function submit() {
    const { template, errors: missing } = templateOf(current.draft);
    setErrors(missing);
    if (Object.keys(missing).length > 0) {
      setView("edit");
      return;
    }
    try {
      if (headDirty) {
        const sent = letterheadOf(head, page.school);
        await saveHead(sent).unwrap();
        setHead(sent);
        setHeadBaseline(sent);
      }
      if (current.id === null || changed) {
        const res = current.id === null ? await create(template).unwrap() : await save({ ...template, id: current.id }).unwrap();
        const { id, ...body } = res.data;
        setCurrent(editing(id, id, body));
      }
      push("success", "Saved");
    } catch (err) {
      setErrors(fieldErrorsOf(err, getApiError));
      push("error", getApiError(err)?.message ?? "Could not save. Please try again.");
    }
  }

  /** What is printed and downloaded: the saved format, empty, to be filled by hand. */
  const blankSheet = () => <MarksheetSheet school={page.school} letterhead={letterheadOf(head, page.school)} template={templateOf(current.draft).template} boardLogo={page.boardLogo} blank />;

  const problems = [...new Set(Object.values(errors))];
  const taken = page.templates.filter((t) => t.id !== current.id).flatMap((t) => t.classIds);

  return (
    <div className="space-y-4">
      <PageTabs
        label="Marksheet template"
        variant="card"
        value={tabs.some((t) => t.id === current.tab) ? current.tab : tabs[0].id}
        onChange={pick}
        tabs={tabs.map((t) => ({ id: t.id, label: t.label }))}
      />

      <div className="grid items-start gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
        {/* Stays in sight while the sheet is scrolled, so Save is always at hand. */}
        <Card className="min-w-0 space-y-3 p-4 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
          <div className="space-y-2 border-b border-border pb-3">
            {(changed || headDirty) && <p className="text-sm font-semibold text-warning">Unsaved changes</p>}
            <Button size="sm" className="w-full" loading={busy} disabled={!canSave} onClick={() => void submit()}>
              <Save className="size-4" aria-hidden />
              Save
            </Button>
            {current.id !== null && !changed && !headDirty && (
              <>
                <Button variant="secondary" size="sm" className="w-full" loading={downloading} disabled={downloading} onClick={() => setDownloading(true)}>
                  <Download className="size-4" aria-hidden />
                  Download PDF
                </Button>
                <Button variant="secondary" size="sm" className="w-full" onClick={() => setPrinting(true)}>
                  <Printer className="size-4" aria-hidden />
                  Print
                </Button>
              </>
            )}
            <Button variant="outline" size="sm" className="w-full" disabled={!(changed || headDirty) || busy} onClick={reset}>
              <RotateCcw className="size-4" aria-hidden />
              Reset
            </Button>
          </div>
          <Field id="ms-name" label="Template name">
            <Input id="ms-name" value={current.draft.name} maxLength={60} aria-invalid={!!errors.name} onChange={(e) => change({ name: e.target.value })} />
          </Field>
          <Field id="ms-classes" label="Classes" optional>
            <MultiSelect
              id="ms-classes"
              value={current.draft.classIds}
              onChange={(classIds) => change({ classIds })}
              options={page.classes.map((c) => ({ value: c.id, label: c.name }))}
              disabledValues={taken}
              placeholder="Choose classes"
            />
          </Field>
          <PageTabs
            label="Edit or preview"
            variant="pill"
            value={view}
            onChange={setView}
            tabs={[
              { id: "edit", label: "Edit" },
              { id: "preview", label: "Preview" },
            ]}
          />
          <LayoutCards
            value={head.layout}
            color={head.color}
            onPick={(layout, color) => changeHead({ layout, color, titleColor: null })}
            paper={(layout, color) => <MarksheetSheet school={page.school} letterhead={{ ...letterheadOf(head, page.school), layout, color }} template={templateOf(current.draft).template} boardLogo={page.boardLogo} />}
          />
            <div role="group" aria-label="Colour" className="flex flex-wrap items-center gap-2">
              {MARKSHEET_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-label={`Colour ${color}`}
                  aria-pressed={head.color === color}
                  onClick={() => changeHead({ color })}
                  style={{ backgroundColor: color }}
                  className={cn("size-7 cursor-pointer rounded-full ring-offset-2 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/40", head.color === color && "ring-2 ring-primary")}
                />
              ))}
              <input type="color" aria-label="Own colour" value={head.color} onChange={(e) => changeHead({ color: e.target.value })} className="size-8 cursor-pointer rounded border border-border bg-transparent" />
            </div>
          <Button variant="outline" size="sm" className="w-full" aria-expanded={design} onClick={() => setDesign((v) => !v)}>
            <Palette className="size-4" aria-hidden />
            Design
          </Button>
          {design && (
            <div className="space-y-3 rounded-xl border border-border p-3">
              <label className="flex items-center justify-between gap-2 text-sm font-medium text-foreground">
                Heading colour
                <input type="color" aria-label="Heading colour" value={head.titleColor ?? head.color} onChange={(e) => changeHead({ titleColor: e.target.value })} className="size-8 cursor-pointer rounded border border-border bg-transparent" />
              </label>
              <Switch checked={head.fieldStyle === "boxes"} onChange={(on) => changeHead({ fieldStyle: on ? "boxes" : "lines" })}>
                Student details in boxes
              </Switch>
              <Switch checked={head.watermarkLogo} onChange={(watermarkLogo) => changeHead({ watermarkLogo })}>
                Logo watermark
              </Switch>
              <Switch checked={head.watermarkName} onChange={(watermarkName) => changeHead({ watermarkName })}>
                Name watermark
              </Switch>
              <Select aria-label="Text size" value={head.textSize} options={MARKSHEET_TEXT_SIZES} onChange={(v) => changeHead({ textSize: v as MarksheetLetterhead["textSize"] })} />
            </div>
          )}
          <div className="space-y-2 border-t border-border pt-3">
            <Button variant="outline" size="sm" className="w-full" onClick={copy}>
              <Copy className="size-4" aria-hidden />
              Copy template
            </Button>
            {current.id !== null && (
              <Button variant="ghost" size="sm" className="w-full" onClick={() => setRemoving(true)}>
                <Trash2 className="size-4" aria-hidden />
                Remove
              </Button>
            )}
          </div>
        </Card>

        <div className="min-w-0 space-y-4">
          {problems.length > 0 && (
            <div role="alert" className="rounded-xl border border-danger/40 bg-surface px-4 py-3 text-sm font-medium text-danger">
              {problems.map((text) => (
                <p key={text}>{text}</p>
              ))}
            </div>
          )}

          {/* No height limit: the whole sheet shows. */}
          <div className="overflow-x-auto rounded-2xl bg-surface-muted p-2">
            <div ref={fitRef}>
              <div className="mx-auto w-fit shadow-card" style={{ zoom }}>
                {view === "edit" ? (
                  <MarksheetEditor draft={current.draft} change={change} head={head} changeHead={changeHead} page={page} errors={errors} onBoardLogo={(file) => void boardLogo(file)} />
                ) : (
                  <MarksheetSheet school={page.school} letterhead={letterheadOf(head, page.school)} template={templateOf(current.draft).template} boardLogo={page.boardLogo} />
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {leaving && (
        <ConfirmModal
          title="Leave without saving?"
          confirmLabel="Leave"
          onClose={() => setLeaving(null)}
          onConfirm={async () => {
            open(leaving);
          }}
        >
          <p>What you changed here is not saved.</p>
        </ConfirmModal>
      )}
      {removing && current.id !== null && (
        <ConfirmModal
          title="Remove this template?"
          confirmLabel="Remove"
          onClose={() => setRemoving(false)}
          onConfirm={async () => {
            await remove(current.id!).unwrap();
            const next = page.templates.find((t) => t.id !== current.id);
            setCurrent(next ? editing(next.id, next.id, next) : first());
            setErrors({});
          }}
        >
          <p>{current.baseline.name}</p>
        </ConfirmModal>
      )}
      {printing && (
        <PrintPortal onDone={printed}>
          {/* The paper is the whole page: no margin of the printer's around it. */}
          <style>{"@page { size: A4; margin: 0; }"}</style>
          {blankSheet()}
        </PrintPortal>
      )}
      {downloading && (
        <PdfPortal fileName={pdfName(`${current.draft.name} marksheet`)} onDone={downloaded} onError={notDownloaded}>
          {blankSheet()}
        </PdfPortal>
      )}
    </div>
  );
}

/** Settings > Marksheet template: the school's header and footer, and a format for each group of classes, changed on the sheet itself. */
export function MarksheetTab() {
  const { data, error } = useGetMarksheetQuery();
  if (data) return <Designer page={data.data} />;
  if (error) return <Card className="p-5 text-sm text-danger">{getApiError(error)?.message ?? "Could not load."}</Card>;
  return <Skeleton className="h-96 w-full" />;
}
