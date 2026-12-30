import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router";
import { ArrowRight, ChevronDown, History, X } from "lucide-react";
import { useAppSelector } from "../../redux/hooks";
import { useGetHistoryQuery, useLazyGetHistoryQuery } from "../../redux/api/historyApi";
import { canOnSchool } from "../../utils/permissions";
import { cn } from "../../utils/helpers";
import { fieldLabel, historyScopeOf } from "../../utils/historyScope";
import type { HistoryItem, HistoryQuery, UserRole } from "../../types";
import { ROLE_LABELS } from "./nav-config";
import { Skeleton } from "../ui/Skeleton";

const IST = "Asia/Kolkata";
const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: IST });

function dayTitle(iso: string, now = new Date()): string {
  const key = dayKey(iso);
  if (key === dayKey(now.toISOString())) return "Today";
  if (key === dayKey(new Date(now.getTime() - 86_400_000).toISOString())) return "Yesterday";
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: IST });
}
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: IST });
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");
const roleOf = (by: HistoryItem["by"]) => by.roleLabel ?? ROLE_LABELS[by.role as UserRole] ?? by.role;

function Row({ item, showArea, onOpen }: { item: HistoryItem; showArea: boolean; onOpen: (link: string) => void }) {
  const [open, setOpen] = useState(false);
  // Before → after when the save changed a record; what was sent when it made a new one.
  const diffs = item.changes ?? [];
  const count = diffs.length > 0 ? diffs.length : item.fields.length;
  const manyModels = new Set(diffs.map((c) => c.model)).size > 1;
  return (
    <li className="flex gap-3 px-4 py-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary-deep">{initials(item.by.name)}</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-sm font-semibold text-foreground">{item.by.name}</span>
          <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-semibold text-foreground-muted">{roleOf(item.by)}</span>
          <span className="ml-auto text-xs text-foreground-muted">{timeOf(item.at)}</span>
        </div>
        <p className="mt-0.5 text-sm text-foreground">
          {item.link ? (
            <button onClick={() => onOpen(item.link!)} className="text-left hover:text-primary hover:underline">
              {item.did}
            </button>
          ) : (
            item.did
          )}
        </p>
        {(item.detail || showArea) && (
          <p className="mt-0.5 text-xs text-foreground-muted">{[item.detail, showArea ? item.areaLabel : null].filter(Boolean).join(" · ")}</p>
        )}
        {count > 0 && (
          <>
            <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="mt-1 flex items-center gap-1 text-xs font-semibold text-primary">
              Changes ({count})
              <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} aria-hidden />
            </button>
            {open && (
              <dl className="mt-1.5 space-y-1.5 rounded-lg bg-surface-muted px-3 py-2 text-xs">
                {diffs.length > 0
                  ? diffs.map((c, i) => (
                      <div key={`${c.model}-${c.key}-${i}`}>
                        <dt className="text-foreground-muted">{manyModels ? `${c.model} · ${fieldLabel(c.key)}` : fieldLabel(c.key)}</dt>
                        <dd className="flex flex-wrap items-center gap-1.5 break-words">
                          <span className="text-danger line-through decoration-danger/50">{c.from ?? "Empty"}</span>
                          <ArrowRight className="size-3 shrink-0 text-foreground-muted" aria-label="became" />
                          <span className="font-semibold text-success">{c.to ?? "Empty"}</span>
                        </dd>
                      </div>
                    ))
                  : item.fields.map((f) => (
                      <div key={f.key} className="flex gap-2">
                        <dt className="shrink-0 text-foreground-muted">{fieldLabel(f.key)}</dt>
                        <dd className="min-w-0 break-words font-medium text-foreground">{f.value ?? "Emptied"}</dd>
                      </div>
                    ))}
              </dl>
            )}
          </>
        )}
      </div>
    </li>
  );
}

function HistoryPanel({ onClose }: { onClose: () => void }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const scope = useMemo(() => historyScopeOf(pathname), [pathname]);
  const pageOnly = scope.areas !== undefined || scope.record !== undefined;
  const [whole, setWhole] = useState(!pageOnly);
  const query: HistoryQuery = whole ? {} : { areas: scope.areas, record: scope.record };
  const res = useGetHistoryQuery(query);
  const [loadOlder, olderRes] = useLazyGetHistoryQuery();
  const [older, setOlder] = useState<HistoryItem[]>([]);
  const [olderHasMore, setOlderHasMore] = useState<boolean | null>(null);
  const key = JSON.stringify(query);

  // Another page or tab starts again from the newest.
  useEffect(() => {
    setOlder([]);
    setOlderHasMore(null);
  }, [key]);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [onClose]);

  const newest = res.data?.data.items ?? [];
  const items = [...newest, ...older.filter((o) => !newest.some((n) => n.id === o.id))];
  const hasMore = olderHasMore ?? res.data?.data.hasMore ?? false;

  async function showOlder() {
    const last = items[items.length - 1];
    if (!last) return;
    const got = (await loadOlder({ ...query, before: last.id }).unwrap()).data;
    setOlder((list) => [...list, ...got.items]);
    setOlderHasMore(got.hasMore);
  }

  const days: { title: string; rows: HistoryItem[] }[] = [];
  for (const item of items) {
    const title = dayTitle(item.at);
    if (days[days.length - 1]?.title === title) days[days.length - 1].rows.push(item);
    else days.push({ title, rows: [item] });
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fade-in absolute inset-0 bg-black/30" onClick={onClose} aria-hidden />
      <aside role="dialog" aria-label="History" className="slide-in-right relative flex h-full w-full max-w-md flex-col border-l border-border bg-surface shadow-float">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <History className="size-5 text-primary" aria-hidden />
            <p className="text-base font-bold text-foreground">History</p>
          </div>
          <button onClick={onClose} aria-label="Close history" className="rounded-full p-1.5 text-foreground-muted hover:bg-surface-muted hover:text-foreground">
            <X className="size-5" aria-hidden />
          </button>
        </div>
        {pageOnly && (
          <div role="tablist" className="flex gap-1 border-b border-border px-4 py-2">
            {[
              { on: false, label: scope.label },
              { on: true, label: "Whole school" },
            ].map((tab) => (
              <button
                key={tab.label}
                role="tab"
                aria-selected={whole === tab.on}
                onClick={() => setWhole(tab.on)}
                className={cn(
                  "rounded-full px-3 py-1.5 text-xs font-semibold transition-colors",
                  whole === tab.on ? "bg-primary-soft text-primary-deep" : "text-foreground-muted hover:bg-surface-muted",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
        <div className="flex-1 overflow-y-auto">
          {res.isLoading || res.isFetching && items.length === 0 ? (
            <div className="space-y-2 p-4">
              <Skeleton className="h-14 rounded-xl" />
              <Skeleton className="h-14 rounded-xl" />
              <Skeleton className="h-14 rounded-xl" />
            </div>
          ) : res.isError ? (
            <p className="px-4 py-10 text-center text-sm text-danger">Could not load the history</p>
          ) : items.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-foreground-muted">Nothing changed yet</p>
          ) : (
            <>
              {days.map((day) => (
                <section key={day.title}>
                  <h3 className="sticky top-0 z-10 bg-surface-muted px-4 py-1.5 text-[11px] font-bold uppercase tracking-wide text-foreground-muted">{day.title}</h3>
                  <ul className="divide-y divide-border">
                    {day.rows.map((item) => (
                      <Row
                        key={item.id}
                        item={item}
                        showArea={whole || scope.record !== undefined}
                        onOpen={(link) => {
                          onClose();
                          navigate(link);
                        }}
                      />
                    ))}
                  </ul>
                </section>
              ))}
              {hasMore && (
                <div className="p-3 text-center">
                  <button onClick={() => void showOlder()} disabled={olderRes.isFetching} className="rounded-lg px-3 py-1.5 text-sm font-semibold text-primary hover:bg-primary-soft disabled:opacity-60">
                    {olderRes.isFetching ? "Loading…" : "Show older"}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </aside>
    </div>,
    document.body,
  );
}

/**
 * History in the top bar of every page (docs/history.md): who added or changed what, their role, and when. It opens a panel on the right with
 * the open page's saves (one student's, the fees'...) and the whole school's. Only for whom the school lets see it (history.view).
 */
export function HistoryButton() {
  const user = useAppSelector((state) => state.auth.user);
  const [open, setOpen] = useState(false);
  if (!user?.tenantId || !canOnSchool(user, "history.view")) return null;
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label="History"
        title="History"
        className="flex size-10 items-center justify-center rounded-full text-foreground-muted transition-colors max-sm:size-9 hover:bg-surface-muted hover:text-foreground"
      >
        <History className="size-5" aria-hidden />
      </button>
      {open && <HistoryPanel onClose={() => setOpen(false)} />}
    </>
  );
}
