import { ChevronDown, Pencil } from "lucide-react";
import type { Promotion, PromotionEntry, PromotionOutcome } from "../../../types";
import { keyOf, plural, sectionedName } from "../../../utils/academics";
import { needsStream } from "../../../utils/classNumber";
import { cn } from "../../../utils/helpers";
import { changesStream, oddMove } from "../../../utils/promotion";
import { Button, quietButtonClass } from "../../ui/Button";
import { Input } from "../../ui/Input";
import { Select } from "../../ui/Select";
import type { PromotionEditor } from "./usePromotionEdits";
import { StudentTags } from "../StudentTags";

const OUTCOMES: { value: PromotionOutcome; label: string; said: string }[] = [
  { value: "promote", label: "Promote", said: "Moves up" },
  { value: "retain", label: "Stay", said: "Stays" },
  { value: "pending", label: "Pending", said: "Result pending" },
  { value: "leave", label: "Leave", said: "Leaves" },
];
/** "38 moving up · 2 staying": only what there is. */
const COUNTED: Record<PromotionOutcome, string> = { promote: "moving up", retain: "staying", pending: "pending", leave: "leaving" };

export interface ClassGroup {
  classId: string;
  className: string;
  entries: PromotionEntry[];
}

/** What a draft list lets a person do with a class: the page asks first where that is needed (`onAll`), and opens the window for one student's class and section (`onPlace`). */
export interface ClassEditing {
  editor: PromotionEditor;
  onAll: (group: ClassGroup, outcome: PromotionOutcome, classId?: string) => void;
  onPlace: (entry: PromotionEntry) => void;
}

/** A cell stands under its heading in a table, and beside the others on a narrow screen, where every student is a small card. */
const CELL = "@4xl:table-cell @4xl:px-4 @4xl:py-2.5";

/**
 * One class of a promotion list: what its students do, added up, and a line for each student. On a draft (`editing`) every line can be
 * changed, and the whole class with one press; otherwise it only shows the list, with what happened since on one that is done.
 * `shown`: the students the search and the filter let through; while some are hidden, nothing is done to the whole class.
 */
export function PromotionClass({ promotion, group, shown, open, onToggle, editing }: { promotion: Promotion; group: ClassGroup; shown: PromotionEntry[]; open: boolean; onToggle?: () => void; editing?: ClassEditing }) {
  const editor = editing?.editor;
  const outcomeOf = (e: PromotionEntry) => editor?.outcomeOf(e) ?? e.outcome;
  const counts = OUTCOMES.flatMap(({ value }) => {
    const n = group.entries.filter((e) => outcomeOf(e) === value).length;
    return n > 0 ? [`${n} ${COUNTED[value]}`] : [];
  });
  const all = shown.length === group.entries.length;
  const split = group.entries.some((e) => e.from.sectionCount > 1);
  const since = promotion.status === "applied";

  return (
    <section aria-label={group.className} className="@container overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-card">
      <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 bg-background px-4 py-3", open && "border-b border-border")}>
        <h2 className="text-section-heading">
          {onToggle ? (
            <button type="button" aria-expanded={open} onClick={onToggle} className="flex cursor-pointer items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20">
              <ChevronDown className={cn("size-4 text-foreground-muted transition-transform", !open && "-rotate-90")} aria-hidden />
              {group.className}
            </button>
          ) : (
            group.className
          )}
        </h2>
        <p className="text-xs font-semibold text-foreground-muted">
          {plural(group.entries.length, "student")}: {counts.join(" · ")}
          {!all && ` · ${shown.length} shown`}
        </p>
        {open && editing && all && (
          <div className="flex w-full flex-wrap items-center gap-2 @4xl:ml-auto @4xl:w-auto">
            <div className="w-44">
              <Select
                id={`goes-to-${group.classId}`}
                aria-label={`Send all of ${group.className} to`}
                value=""
                placeholder="Send all to…"
                options={promotion.targets.filter((t) => !needsStream(t.className)).map((t) => ({ value: t.classId, label: t.className }))}
                onChange={(classId) => editing.onAll(group, "promote", classId)}
              />
            </div>
            <Button variant="outline" size="sm" onClick={() => editing.onAll(group, "retain")}>
              All stay in {group.className}
            </Button>
            <Button variant="outline" size="sm" onClick={() => editing.onAll(group, "pending")}>
              All results pending
            </Button>
            <Button variant="outline" size="sm" onClick={() => editing.onAll(group, "leave")}>
              All leaving
            </Button>
          </div>
        )}
      </div>

      {open && (
        // Fixed widths: a column that grew with its words would move the buttons from under the pointer.
        <table className="block w-full border-collapse text-sm @4xl:table @4xl:table-fixed" aria-label={`Students of ${group.className}`}>
          <thead className="hidden @4xl:table-header-group">
            <tr className="border-b border-border text-left text-xs font-bold uppercase tracking-wider text-foreground-muted">
              <th scope="col" className="px-4 py-2">
                Student
              </th>
              {/* A class with one section is just the class: no Section column. */}
              {split && (
                <th scope="col" className="w-24 px-4 py-2">
                  Section
                </th>
              )}
              <th scope="col" className="w-32 px-4 py-2">
                Result %
              </th>
              <th scope="col" className={cn("px-4 py-2", editing ? "w-[18.5rem]" : "w-36")}>
                What happens
              </th>
              <th scope="col" className="w-60 px-4 py-2">
                In {promotion.toYear.name}
              </th>
              {since && (
                <th scope="col" className="w-52 px-4 py-2">
                  Since then
                </th>
              )}
            </tr>
          </thead>
          <tbody className="block @4xl:table-row-group">
            {shown.map((e) => (
              <Line key={e.studentId} promotion={promotion} e={e} split={split} since={since} editing={editing} />
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

const Tag = ({ children }: { children: string }) => <span className="ml-2 rounded-full bg-warning-soft px-2 py-0.5 text-xs font-bold text-warning">{children}</span>;

function Line({ promotion, e, split, since, editing }: { promotion: Promotion; e: PromotionEntry; split: boolean; since: boolean; editing?: ClassEditing }) {
  const editor = editing?.editor;
  const { targets } = promotion;
  const target = targets.find((t) => t.classId === e.from.classId);
  const outcome = editor?.outcomeOf(e) ?? e.outcome;
  const goes = outcome === "promote" ? (editor ? editor.classOf(e) : (e.to?.classId ?? "")) : "";
  const goesName = targets.find((t) => t.classId === goes)?.className ?? e.to?.className ?? "";
  const odd = goes ? oddMove(targets, e.from.classId, goes) : null;
  const choices = target?.choices ?? [];
  // The class picked when it is another one than those above ("Send all to...").
  const options = [...choices, ...(goes && !choices.some((c) => c.classId === goes) ? [{ classId: goes, className: goesName }] : [])].map((c) => ({ value: c.classId, label: c.className }));
  const failed = editor?.isTyped(e) ? [] : (e.result?.failed ?? []);
  const picks = !!editor && outcome === "promote" && choices.length > 0;
  const where = placeWords(promotion, e, outcome, goes, editor);
  // A class and a section can be chosen for one who goes on; a section for one who stays in a class with several.
  const movable = editing && ((outcome === "promote" && goes !== "") || (outcome === "retain" && (target?.sections.length ?? 0) > 1));

  return (
    <tr className={cn("flex flex-wrap items-start gap-x-4 gap-y-2 border-t border-surface-muted px-4 py-3 first:border-t-0 @4xl:table-row", editor?.isChanged(e) && "bg-warning-soft/40")}>
      <td className={cn(CELL, "min-w-0 flex-1 basis-48")}>
        <span className="block font-semibold text-foreground">
          {e.name}<StudentTags id={e.studentId} />
          {e.newcomer && <Tag>New</Tag>}
        </span>
        <span className="block font-mono text-xs text-foreground-muted">{e.admissionNumber}</span>
        {e.closedClass && <span className="block text-xs font-semibold text-warning">{e.closedClass} is closed, please check</span>}
      </td>
      {split && (
        <td className={cn(CELL, "text-foreground-muted")}>
          <span className="@4xl:hidden">Section </span>
          {e.from.sectionName ?? "-"}
        </td>
      )}
      <td className={CELL}>
        <span className="flex items-center gap-2">
          <span className="text-xs text-foreground-muted @4xl:hidden">Result %</span>
          {editor ? (
            <Input type="number" min={0} max={100} aria-label={`${e.name}: percent`} value={editor.percentOf(e) ?? ""} onChange={(event) => editor.typePercent(e, event.target.value)} className="w-20" />
          ) : (
            <span className="font-semibold text-foreground">{e.result?.percent ?? "-"}</span>
          )}
        </span>
        {failed.length > 0 && <span className="mt-1 block text-xs font-semibold text-danger">Failed: {failed.join(", ")}</span>}
        {!editor?.isTyped(e) && e.result?.incomplete && <span className="mt-1 block text-xs font-semibold text-warning">Marks incomplete</span>}
      </td>
      <td className={CELL}>
        {editor ? (
          <div role="group" aria-label={`What happens to ${e.name}`} className="inline-flex gap-0.5 rounded-lg border border-border bg-surface p-0.5">
            {OUTCOMES.map((o) => (
              <button
                key={o.value}
                type="button"
                aria-pressed={outcome === o.value}
                aria-label={`${e.name}: ${o.label}`}
                disabled={o.value === "promote" && outcome !== "promote" && e.outcome !== "promote" && !!target?.last}
                title={o.value === "promote" && target?.last ? `${e.from.className} is the last class` : undefined}
                onClick={() => editor.press(e, o.value)}
                className={cn(
                  "h-8 cursor-pointer rounded-md px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25 disabled:cursor-not-allowed disabled:opacity-40",
                  outcome === o.value ? (o.value === "leave" ? "bg-danger-soft text-danger" : "bg-primary text-primary-foreground") : "text-foreground-muted hover:bg-background hover:text-foreground"
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
        ) : (
          <span className="text-sm font-semibold text-foreground">{OUTCOMES.find((o) => o.value === outcome)!.said}</span>
        )}
      </td>
      <td className={cn(CELL, "min-w-0 basis-full font-semibold", outcome === "leave" ? "text-danger" : "text-foreground")}>
        {picks && (
          <div className="mb-1 w-52 max-w-full">
            <Select
              id={`stream-${e.studentId}`}
              aria-label={`${e.name}: goes to`}
              value={goes}
              placeholder="Choose the class"
              options={options}
              onChange={(classId) => editor.change([{ studentId: e.studentId, outcome: "promote", classId }])}
            />
          </div>
        )}
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {/* Where the class is in the box above, only its section is left to say. */}
          {(!picks || where.section) && <span>{picks ? `Section ${where.section}` : where.text}</span>}
          {movable && (
            <button type="button" className={cn(quietButtonClass, "h-7 px-2")} aria-label={`${e.name}: change class or section`} onClick={() => editing.onPlace(e)}>
              <Pencil className="size-3" aria-hidden />
              Change
            </button>
          )}
        </span>
        {outcome === "promote" && changesStream(e, goesName) && <span className="mt-1 block text-xs font-bold text-warning">Stream change</span>}
        {odd && <span className={cn("mt-1 block text-xs font-bold", odd.why === "lower" ? "text-danger" : "text-warning")}>{odd.why === "lower" ? "Lower class" : odd.why === "same" ? "Same class" : `Skips ${odd.skipped.join(", ")}`}</span>}
      </td>
      {since && (
        <td className={cn(CELL, "text-foreground-muted")}>
          {e.later && <span className="@4xl:hidden">Since then: </span>}
          {e.later ?? <span className="hidden @4xl:inline">-</span>}
        </td>
      )}
    </tr>
  );
}

/** Where a student is next year, in words, and the section on its own when the class has several. */
function placeWords({ targets, status }: Promotion, e: PromotionEntry, outcome: PromotionOutcome, goes: string, editor?: PromotionEditor): { text: string; section: string | null } {
  if (outcome === "leave") return { text: status === "applied" ? "Left the school" : "Leaves the school", section: null };
  // A list that is done says the places as they were given.
  if (!editor) {
    const place = e.to ? sectionedName(e.to.className, e.to.sectionName, e.to.sectionCount) : null;
    if (outcome === "promote") return { text: place ?? "Not chosen yet", section: null };
    const stays = `Stays in ${place ?? e.from.className}`;
    return { text: outcome === "pending" ? `${stays} until ${e.newcomer ? "you decide" : "the result is in"}` : stays, section: null };
  }
  const target = targets.find((t) => t.classId === (outcome === "promote" ? goes : e.from.classId));
  if (outcome === "promote" && !target) return { text: "Not chosen yet", section: null };
  const sections = target?.sections ?? [];
  const className = target?.className ?? e.from.className;
  const own = sections.find((s) => keyOf(s.name) === keyOf(e.from.sectionName ?? ""));
  const section = sections.length > 1 ? ((sections.find((s) => s.id === editor.sectionOf(e)) ?? own)?.name ?? null) : null;
  const place = section ? sectionedName(className, section, sections.length) : className;
  // No section has the name of theirs: the emptiest one, which the server finds when the list is saved.
  const later = sections.length > 1 && !section ? " (section is set when you save)" : "";
  if (outcome === "promote") return { text: `${place}${later}`, section };
  return { text: `Stays in ${outcome === "pending" ? `${className} until ${e.newcomer ? "you decide" : "the result is in"}` : `${place}${later}`}`, section };
}
