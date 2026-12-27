import { useCallback, useState, type CSSProperties, type ReactNode } from "react";
import { CalendarCheck, CalendarPlus, ChevronDown, Copy, Download, LayoutTemplate, Palette, Printer, RotateCcw, Save, Trash2, type LucideIcon } from "lucide-react";
import { MARKSHEET_BLANK, MARKSHEET_COLORS, MARKSHEET_DEFAULT, MARKSHEET_LAYOUTS, MARKSHEET_TEXT_SIZES } from "../../../constants/marksheet";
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
import { examsToFill, fillFromTimetable, type Filled } from "../../../utils/marksheetFill";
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
import { FillFromTimetable } from "./FillFromTimetable";
import { LayoutCards } from "./LayoutCards";
import { MarksheetEditor } from "./MarksheetEditor";
import { SheetStage } from "./SheetStage";
import { useRestOfScreen } from "./useRestOfScreen";
import { DiscardDialog, LeaveGuard } from "../../ui/LeaveGuard";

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
/**
 * What a school that has saved no template begins with: the sample (MARKSHEET_DEFAULT) to look at and learn from, until the exam timetable has a paper; from then on the
 * sample is gone and the template is what the timetable says (2026-12-22, the owner: "jab exam timetable bane to default hat jaye aur vahi aaye jo timetable me set hua").
 * The server draws a class's marksheet the same way, per class. Nothing is saved until the school presses Save.
 */
function first(page: MarksheetPage): Editing {
  const classes = page.classes.map((c) => c.id);
  const timetable = page.timetable ?? [];
  const exams = examsToFill(timetable, classes);
  if (exams.length === 0) return editing(FIRST, null, MARKSHEET_DEFAULT);
  const built = fillFromTimetable(draftOf({ ...MARKSHEET_DEFAULT, columns: [], subjects: [] }), timetable, exams.map((e) => e.name), classes).draft;
  return { tab: FIRST, id: null, draft: built, baseline: built };
}

/** The school's own templates (the one it begins with, until it has saved any), then an empty one. */
function tabsOf(page: MarksheetPage) {
  const saved = page.templates.map((t) => ({ id: t.id, label: t.name, open: () => editing(t.id, t.id, t) }));
  const taken = new Set(page.templates.map((t) => t.name.toLowerCase()));
  let name = MARKSHEET_BLANK.name;
  for (let n = 2; taken.has(name.toLowerCase()); n += 1) name = `${MARKSHEET_BLANK.name} ${n}`;
  return [...(saved.length ? saved : [{ id: FIRST, label: MARKSHEET_DEFAULT.name, open: () => first(page) }]), { id: NEW, label: "+ New", open: () => editing(NEW, null, { ...MARKSHEET_BLANK, name }) }];
}

/** A part of the controls that opens and closes under its heading. */
/** A column with no exam chosen takes the marks of the exam named as it is. */
const SAME_NAME = "same-name";

function Part({ icon: Icon, title, note, open, onToggle, children }: { icon: LucideIcon; title: string; note?: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-border">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full cursor-pointer items-center gap-3 rounded-xl p-2.5 text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
          <Icon className="size-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-foreground">{title}</span>
          {note && <span className="block text-xs text-foreground-muted">{note}</span>}
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-foreground-muted transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && <div className="space-y-3 border-t border-border p-2">{children}</div>}
    </div>
  );
}

function Designer({ page }: { page: MarksheetPage }) {
  const tabs = tabsOf(page);
  const [current, setCurrent] = useState<Editing>(() => tabs[0].open());
  const [head, setHead] = useState<MarksheetLetterhead>(page.letterhead);
  const [headBaseline, setHeadBaseline] = useState<MarksheetLetterhead>(page.letterhead);
  const [view, setView] = useState<"edit" | "preview">("preview");
  const [layouts, setLayouts] = useState(true);
  const [design, setDesign] = useState(false);
  const [examsOpen, setExamsOpen] = useState(false);
  const [screenRef, height] = useRestOfScreen();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [leaving, setLeaving] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [filling, setFilling] = useState(false);
  const [filled, setFilled] = useState<Filled | null>(null);
  const [printing, setPrinting] = useState(false);
  const printed = useCallback(() => setPrinting(false), []);
  const [create, creating] = useCreateMarksheetTemplateMutation();
  const [save, saving] = useSaveMarksheetTemplateMutation();
  const [saveHead, savingHead] = useSaveMarksheetLetterheadMutation();
  const [remove] = useRemoveMarksheetTemplateMutation();
  const [saveLogo] = useSaveMarksheetLogoMutation();
  const [removeLogo] = useRemoveMarksheetLogoMutation();
  const { push } = useToast();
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
    setFilled(null);
    // An empty one is there to be filled.
    if (tabId === NEW) setView("edit");
  };
  /** Moving to another template throws away its changes: asked first. The header and footer are every template's, so they stay. */
  const pick = (tabId: string) => (changed ? setLeaving(tabId) : open(tabId));
  const changeHead = (patch: Partial<MarksheetLetterhead>) => setHead((h) => ({ ...h, ...patch }));
  const change = (patch: Partial<TemplateDraft>) => setCurrent((c) => ({ ...c, draft: { ...c.draft, ...patch } }));

  function reset() {
    setFilled(null);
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
    setView("edit");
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
      setFilled(null);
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
  // The classes this template is for: those chosen; with none, every class that no other template has.
  const forClasses = current.draft.classIds.length ? current.draft.classIds : page.classes.map((c) => c.id).filter((id) => !taken.includes(id));

  function fill(exams: string[]) {
    const result = fillFromTimetable(current.draft, page.timetable ?? [], exams, forClasses);
    setCurrent((c) => ({ ...c, draft: result.draft }));
    setFilled(result);
    setFilling(false);
    setErrors({});
    setView("edit");
  }

  return (
    // Beside each other they fill the screen: the controls and the sheet scroll by themselves, the page does not.
    <div ref={screenRef} style={height ? ({ "--rest": `${height}px` } as CSSProperties) : undefined} className="grid gap-4 lg:h-[var(--rest,auto)] lg:grid-cols-[17rem_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] xl:grid-cols-[20rem_minmax(0,1fr)]">
      <div className="flex min-h-0 min-w-0 flex-col gap-3">
        <Card className="shrink-0 space-y-2 p-3">
          <div className="flex min-h-8 items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
              {(changed || headDirty) && (
                <>
                  <span className="size-2 rounded-full bg-warning" aria-hidden />
                  Unsaved changes
                </>
              )}
            </p>
            <Button variant="ghost" size="sm" disabled={!(changed || headDirty) || busy} onClick={reset}>
              <RotateCcw className="size-4" aria-hidden />
              Reset
            </Button>
          </div>
          <Button size="sm" className="w-full" loading={busy} disabled={!canSave} onClick={() => void submit()}>
            <Save className="size-4" aria-hidden />
            Save
          </Button>
          {current.id !== null && !changed && !headDirty && (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" size="sm" aria-label="Download PDF" loading={downloading} disabled={downloading} onClick={() => setDownloading(true)}>
                <Download className="size-4" aria-hidden />
                PDF
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setPrinting(true)}>
                <Printer className="size-4" aria-hidden />
                Print
              </Button>
            </div>
          )}
        </Card>

        <Card className="ms-scroll space-y-3 p-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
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
          <Button variant="secondary" size="sm" className="w-full" onClick={() => setFilling(true)}>
            <CalendarPlus className="size-4" aria-hidden />
            Fill from exam timetable
          </Button>
          <Part icon={CalendarCheck} title="Exams" open={examsOpen} onToggle={() => setExamsOpen((v) => !v)}>
            {current.draft.columns.map((c, i) => (
              <Field key={i} id={`ms-exam-${i}`} label={c.label || `Column ${i + 1}`}>
                <Select
                  id={`ms-exam-${i}`}
                  value={c.exam ?? SAME_NAME}
                  // An exam chosen in an earlier year stays in the list until this year has it too.
                  options={[{ value: SAME_NAME, label: "Same name" }, ...[...new Set([...(page.exams ?? []), ...(c.exam ? [c.exam] : [])])].map((name) => ({ value: name, label: name }))]}
                  onChange={(exam) => change({ columns: current.draft.columns.map((x, k) => (k !== i ? x : { label: x.label, counts: x.counts, ...(exam === SAME_NAME ? {} : { exam }) })) })}
                />
              </Field>
            ))}
          </Part>
          <Part icon={LayoutTemplate} title="Layout" note={MARKSHEET_LAYOUTS.find((l) => l.value === head.layout)?.label} open={layouts} onToggle={() => setLayouts((v) => !v)}>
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
          </Part>
          <Part icon={Palette} title="Design" open={design} onToggle={() => setDesign((v) => !v)}>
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
          </Part>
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
      </div>

      <SheetStage
        view={view}
        onView={setView}
        tabs={
          <PageTabs
            label="Marksheet template"
            variant="card"
            className="w-fit max-w-full shadow-none"
            value={tabs.some((t) => t.id === current.tab) ? current.tab : tabs[0].id}
            onChange={pick}
            tabs={tabs.map((t) => ({ id: t.id, label: t.label }))}
          />
        }
        notice={
          <>
            {problems.length > 0 && (
              <div role="alert" className="border-b border-danger/40 px-4 py-2 text-sm font-medium text-danger">
                {problems.map((text) => (
                  <p key={text}>{text}</p>
                ))}
              </div>
            )}
            {filled && (
              <div role="status" className="max-h-40 overflow-y-auto border-b border-border px-4 py-2 text-sm text-foreground">
                <p className="font-semibold">
                  {filled.columns.length || filled.subjects.length
                    ? `Added ${filled.columns.length} ${filled.columns.length === 1 ? "column" : "columns"} and ${filled.subjects.length} ${filled.subjects.length === 1 ? "subject" : "subjects"}. Check the sheet, then press Save.`
                    : "The template already has these exams and subjects."}
                </p>
                {filled.notes.map((note) => (
                  <p key={note} className="text-foreground-muted">
                    {note}
                  </p>
                ))}
              </div>
            )}
          </>
        }
      >
        {view === "edit" ? (
          <MarksheetEditor draft={current.draft} change={change} head={head} changeHead={changeHead} page={page} errors={errors} onBoardLogo={(file) => void boardLogo(file)} />
        ) : (
          <MarksheetSheet school={page.school} letterhead={letterheadOf(head, page.school)} template={templateOf(current.draft).template} boardLogo={page.boardLogo} />
        )}
      </SheetStage>

      <LeaveGuard when={changed || headDirty} params={["tab"]} />
      {filling && <FillFromTimetable exams={examsToFill(page.timetable ?? [], forClasses)} onFill={fill} onClose={() => setFilling(false)} />}
      {leaving && (
        <DiscardDialog
          onStay={() => setLeaving(null)}
          onDiscard={() => {
            setLeaving(null);
            open(leaving);
          }}
        />
      )}
      {removing && current.id !== null && (
        <ConfirmModal
          title="Remove this template?"
          confirmLabel="Remove"
          onClose={() => setRemoving(false)}
          onConfirm={async () => {
            await remove(current.id!).unwrap();
            const next = page.templates.find((t) => t.id !== current.id);
            setCurrent(next ? editing(next.id, next.id, next) : first(page));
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
