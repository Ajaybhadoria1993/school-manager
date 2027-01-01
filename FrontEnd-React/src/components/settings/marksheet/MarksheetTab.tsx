import { useCallback, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronDown, Download, LayoutTemplate, Palette, Printer, RotateCcw, Save, type LucideIcon } from "lucide-react";
import { MARKSHEET_COLORS, MARKSHEET_LAYOUTS, MARKSHEET_TEXT_SIZES, SAMPLE_TABLE } from "../../../constants/marksheet";
import { useGetMarksheetQuery, useRemoveMarksheetLogoMutation, useSaveMarksheetDesignMutation, useSaveMarksheetLogoMutation } from "../../../redux/api/documentsApi";
import type { MarksheetDesign, MarksheetLetterhead, MarksheetPage } from "../../../types";
import { getApiError } from "../../../utils/apiErrors";
import { fieldErrorsOf } from "../../../utils/fees";
import { pdfName } from "../../../utils/downloadPdf";
import { cn } from "../../../utils/helpers";
import { designOf, formatOf, letterheadOf } from "../../../utils/marksheet";
import { PdfPortal } from "../../documents/PdfPortal";
import { PrintPortal } from "../../documents/PrintPortal";
import { MarksheetSheet } from "../../marksheet/MarksheetSheet";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { LeaveGuard } from "../../ui/LeaveGuard";
import { Select } from "../../ui/Select";
import { Skeleton } from "../../ui/Skeleton";
import { Switch } from "../../ui/Switch";
import { useToast } from "../../ui/toast-context";
import { useAsk } from "../../ui/useAsk";
import { LayoutCards } from "./LayoutCards";
import { MarksheetEditor } from "./MarksheetEditor";
import { SheetStage } from "./SheetStage";
import { useRestOfScreen } from "./useRestOfScreen";

interface Kept {
  head: MarksheetLetterhead;
  design: MarksheetDesign;
}

/** A part of the controls that opens and closes under its heading. */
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
  const [head, setHead] = useState<MarksheetLetterhead>(page.letterhead);
  const [design, setDesign] = useState<MarksheetDesign>(page.design);
  /** As it was opened or last saved. */
  const [kept, setKept] = useState<Kept>({ head: page.letterhead, design: page.design });
  const [classId, setClassId] = useState("");
  const [view, setView] = useState<"edit" | "preview">("preview");
  const [layouts, setLayouts] = useState(true);
  const [look, setLook] = useState(false);
  const [screenRef, height] = useRestOfScreen();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [printing, setPrinting] = useState(false);
  const printed = useCallback(() => setPrinting(false), []);
  const [save, saving] = useSaveMarksheetDesignMutation();
  const [saveLogo] = useSaveMarksheetLogoMutation();
  const [removeLogo] = useRemoveMarksheetLogoMutation();
  const { push } = useToast();
  const [downloading, setDownloading] = useState(false);
  const downloaded = useCallback(() => setDownloading(false), []);
  const notDownloaded = useCallback(() => push("error", "Could not download the file. Please try again."), [push]);

  const sent = (k: Kept) => ({ ...letterheadOf(k.head, page.school), design: designOf(k.design).design });
  const now = sent({ head, design });
  const dirty = JSON.stringify(now) !== JSON.stringify(sent(kept));
  // The sheet is seen on a class's own exams and subjects; on made-up ones until a class has an exam timetable.
  const shown = page.classes.find((c) => c.id === classId) ?? page.classes.at(0);
  const table = shown ?? SAMPLE_TABLE;
  const format = formatOf(now.design, table);
  const changeHead = (patch: Partial<MarksheetLetterhead>) => setHead((h) => ({ ...h, ...patch }));

  function reset() {
    setErrors({});
    setHead(kept.head);
    setDesign(kept.design);
  }

  const sure = useAsk();

  async function boardLogo(file: File | null) {
    try {
      if (file) await saveLogo(file).unwrap();
      else await removeLogo().unwrap();
    } catch (err) {
      push("error", getApiError(err)?.message ?? "Could not save the logo. Please try again.");
    }
  }

  async function submit() {
    const { errors: missing } = designOf(design);
    setErrors(missing);
    if (Object.keys(missing).length > 0) {
      setView("edit");
      return;
    }
    try {
      await save(now).unwrap();
      const { design: savedDesign, ...savedHead } = now;
      setHead(savedHead);
      setDesign(savedDesign);
      setKept({ head: savedHead, design: savedDesign });
      push("success", "Saved");
    } catch (err) {
      setErrors(fieldErrorsOf(err, getApiError));
      push("error", getApiError(err)?.message ?? "Could not save. Please try again.");
    }
  }

  /** What is printed and downloaded: the saved sheet, empty, to be filled by hand. */
  const blankSheet = () => <MarksheetSheet school={page.school} letterhead={letterheadOf(head, page.school)} template={format} boardLogo={page.boardLogo} blank />;
  const problems = [...new Set(Object.values(errors))];

  return (
    // Beside each other they fill the screen: the controls and the sheet scroll by themselves, the page does not.
    <div ref={screenRef} style={height ? ({ "--rest": `${height}px` } as CSSProperties) : undefined} className="grid gap-4 lg:h-[var(--rest,auto)] lg:grid-cols-[17rem_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] xl:grid-cols-[20rem_minmax(0,1fr)]">
      <div className="flex min-h-0 min-w-0 flex-col gap-3">
        <Card className="shrink-0 space-y-2 p-3">
          <div className="flex min-h-8 items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
              {dirty && (
                <>
                  <span className="size-2 rounded-full bg-warning" aria-hidden />
                  Unsaved changes
                </>
              )}
            </p>
            <Button variant="ghost" size="sm" disabled={!dirty || saving.isLoading} onClick={reset}>
              <RotateCcw className="size-4" aria-hidden />
              Reset
            </Button>
          </div>
          <Button size="sm" className="w-full" loading={saving.isLoading} disabled={!dirty} onClick={() => void submit()}>
            <Save className="size-4" aria-hidden />
            Save
          </Button>
          {!dirty && (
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
          <Part icon={LayoutTemplate} title="Template" note={MARKSHEET_LAYOUTS.find((l) => l.value === head.layout)?.label} open={layouts} onToggle={() => setLayouts((v) => !v)}>
            <LayoutCards
              value={head.layout}
              color={head.color}
              onPick={(layout, color) => changeHead({ layout, color, titleColor: null })}
              paper={(layout, color) => <MarksheetSheet school={page.school} letterhead={{ ...letterheadOf(head, page.school), layout, color }} template={format} boardLogo={page.boardLogo} />}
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
          <Part icon={Palette} title="Design" open={look} onToggle={() => setLook((v) => !v)}>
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
        </Card>
      </div>

      <SheetStage
        view={view}
        onView={setView}
        tabs={
          shown ? (
            <Select className="w-48 max-w-full" aria-label="See it for" value={shown.id} options={page.classes.map((c) => ({ value: c.id, label: c.name }))} onChange={setClassId} />
          ) : (
            <p className="text-sm font-medium text-foreground-muted">Sample marks: no exam timetable yet</p>
          )
        }
        notice={
          problems.length > 0 && (
            <div role="alert" className="border-b border-danger/40 px-4 py-2 text-sm font-medium text-danger">
              {problems.map((text) => (
                <p key={text}>{text}</p>
              ))}
            </div>
          )
        }
      >
        {view === "edit" ? (
          <MarksheetEditor design={design} change={(patch) => setDesign((d) => ({ ...d, ...patch }))} table={table} head={head} changeHead={changeHead} page={page} errors={errors} onBoardLogo={(file) => (file ? void boardLogo(file) : sure.ask({ say: "The second logo will be removed from the marksheets.", yes: "Yes, remove", danger: true }, () => boardLogo(null)))} />
        ) : (
          <MarksheetSheet school={page.school} letterhead={letterheadOf(head, page.school)} template={format} boardLogo={page.boardLogo} />
        )}
      </SheetStage>

      <LeaveGuard when={dirty} params={["tab"]} />
      {sure.dialog}
      {printing && (
        <PrintPortal onDone={printed}>
          {/* The paper is the whole page: no margin of the printer's around it. */}
          <style>{"@page { size: A4; margin: 0; }"}</style>
          {blankSheet()}
        </PrintPortal>
      )}
      {downloading && (
        <PdfPortal fileName={pdfName(`${shown?.name ?? "Blank"} marksheet`)} onDone={downloaded} onError={notDownloaded}>
          {blankSheet()}
        </PdfPortal>
      )}
    </div>
  );
}

/** Settings > Marksheet template: the school picks the design. Each class's exams and subjects come on it from its exam timetable (2027-01-01, the owner). */
export function MarksheetTab() {
  const { data, error } = useGetMarksheetQuery();
  if (data) return <Designer page={data.data} />;
  if (error) return <Card className="p-5 text-sm text-danger">{getApiError(error)?.message ?? "Could not load."}</Card>;
  return <Skeleton className="h-96 w-full" />;
}
