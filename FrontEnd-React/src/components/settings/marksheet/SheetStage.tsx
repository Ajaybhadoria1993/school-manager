import { useEffect, useState, type ReactNode } from "react";
import { Maximize2, Minimize2, Scan, ZoomIn, ZoomOut } from "lucide-react";
import { clampZoom, fitZoom, ZOOM } from "../../../utils/marksheet";
import { cn } from "../../../utils/helpers";
import { PageTabs } from "../../ui/PageTabs";

const tool = "flex size-8 cursor-pointer items-center justify-center rounded-lg border border-border bg-surface text-foreground-muted transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 disabled:cursor-default disabled:opacity-40";

/**
 * Where the sheet is shown: a bar (the templates, Edit or Preview, the size) over a pane that scrolls by itself. Until a size is chosen the
 * sheet is fitted to the pane; full screen lays the whole of it over the page (Esc goes back).
 */
export function SheetStage({ tabs, view, onView, notice, children }: { tabs: ReactNode; view: "edit" | "preview"; onView: (view: "edit" | "preview") => void; notice?: ReactNode; children: ReactNode }) {
  const [pane, setPane] = useState<HTMLDivElement | null>(null);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const [chosen, setChosen] = useState<number | null>(null);
  const [full, setFull] = useState(false);
  const zoom = chosen ?? fitZoom(room, view);

  useEffect(() => {
    if (!pane || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(([entry]) => setRoom({ width: entry.contentRect.width, height: entry.contentRect.height }));
    watch.observe(pane);
    return () => watch.disconnect();
  }, [pane]);

  useEffect(() => {
    if (!full) return;
    const leave = (event: KeyboardEvent) => event.key === "Escape" && setFull(false);
    window.addEventListener("keydown", leave);
    return () => window.removeEventListener("keydown", leave);
  }, [full]);

  return (
    <div className={cn("flex min-h-0 min-w-0 flex-col overflow-hidden border border-border bg-surface", full ? "fixed inset-0 z-50" : "rounded-2xl shadow-card")}>
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        {/* Never so narrow that a tab is cut: what does not fit beside it goes to the next line. */}
        <div className="min-w-48 flex-1">{tabs}</div>
        <PageTabs
          label="Edit or preview"
          variant="pill"
          value={view}
          onChange={(next) => {
            setChosen(null);
            onView(next);
          }}
          tabs={[
            { id: "edit", label: "Edit" },
            { id: "preview", label: "Preview" },
          ]}
        />
        <div className="ml-auto flex items-center gap-1">
          <button type="button" className={tool} aria-label="Zoom out" title="Zoom out" disabled={zoom <= ZOOM.min} onClick={() => setChosen(clampZoom(zoom - ZOOM.step))}>
            <ZoomOut className="size-4" aria-hidden />
          </button>
          <input type="range" aria-label="Zoom level" min={ZOOM.min * 100} max={ZOOM.max * 100} value={Math.round(zoom * 100)} onChange={(e) => setChosen(clampZoom(Number(e.target.value) / 100))} className="w-14 cursor-pointer accent-primary" />
          <button type="button" className={tool} aria-label="Zoom in" title="Zoom in" disabled={zoom >= ZOOM.max} onClick={() => setChosen(clampZoom(zoom + ZOOM.step))}>
            <ZoomIn className="size-4" aria-hidden />
          </button>
          <output aria-label="Zoom" className="w-10 text-center text-sm font-semibold tabular-nums text-foreground-muted">
            {Math.round(zoom * 100)}%
          </output>
          <button type="button" className={tool} aria-label="Fit page" title="Fit page" onClick={() => setChosen(null)}>
            <Scan className="size-4" aria-hidden />
          </button>
          <button type="button" className={tool} aria-label={full ? "Exit full screen" : "Full screen"} title={full ? "Exit full screen" : "Full screen"} onClick={() => setFull((v) => !v)}>
            {full ? <Minimize2 className="size-4" aria-hidden /> : <Maximize2 className="size-4" aria-hidden />}
          </button>
        </div>
      </div>
      {notice}
      {/* On a small screen the pane has a height of its own; beside the controls it takes what is left. */}
      <div ref={setPane} className="ms-scroll h-[70vh] overflow-auto bg-surface-muted p-3 [scrollbar-gutter:stable] lg:h-auto lg:min-h-0 lg:flex-1">
        <div className="mx-auto w-fit shadow-card" style={{ zoom }}>
          {children}
        </div>
      </div>
    </div>
  );
}
