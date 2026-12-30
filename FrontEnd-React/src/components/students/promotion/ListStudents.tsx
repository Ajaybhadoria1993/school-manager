import { useMemo } from "react";
import { Search } from "lucide-react";
import type { Promotion, PromotionEntry } from "../../../types";
import { AS_SAVED, toLookAt } from "../../../utils/promotion";
import { quietButtonClass } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { ChipPicker } from "../../ui/ChipPicker";
import { Input } from "../../ui/Input";
import { PromotionClass, type ClassEditing, type ClassGroup } from "./PromotionClass";
import { OPEN_UP_TO, type Show, type useFinder } from "./useFinder";

const SHOWS: { value: Show; label: string }[] = [
  { value: "all", label: "All" },
  { value: "promote", label: "Moving up" },
  { value: "retain", label: "Staying" },
  { value: "pending", label: "Pending" },
  { value: "leave", label: "Leaving" },
  { value: "look", label: "Needs a look" },
];

/**
 * The students of a promotion list, class by class, with a search and a filter by what happens to them. `editing`: a draft, to be changed;
 * `look`: the ones somebody should look at (`toLookAt`), which the filter offers too. `id`: of the search above them, to scroll there.
 */
export function ListStudents({ id, promotion, finder, look, editing }: { id?: string; promotion: Promotion; finder: ReturnType<typeof useFinder>; look?: ReadonlySet<string>; editing?: ClassEditing }) {
  const { search, show, opened, find, fold } = finder;
  const { entries } = promotion;
  const outcomeOf = editing?.editor.outcomeOf ?? AS_SAVED.outcomeOf;
  const savedLook = useMemo(() => toLookAt(promotion, AS_SAVED).ids, [promotion]);
  const groups = useMemo(() => {
    const byClass = new Map<string, ClassGroup>();
    for (const e of entries) {
      const group = byClass.get(e.from.classId) ?? { classId: e.from.classId, className: e.from.className, entries: [] };
      group.entries.push(e);
      byClass.set(e.from.classId, group);
    }
    return [...byClass.values()];
  }, [entries]);

  const wanted = search.trim().toLowerCase();
  /** A line changed on the screen stays where it was found: it is shown for what it was, and for what it is now. */
  const isShown = (e: PromotionEntry) =>
    (wanted === "" || e.name.toLowerCase().includes(wanted) || e.admissionNumber.toLowerCase().includes(wanted)) &&
    (show === "all" || (show === "look" ? !!look?.has(e.studentId) || savedLook.has(e.studentId) : outcomeOf(e) === show || e.outcome === show));
  const shown = groups.map((group) => ({ group, entries: group.entries.filter(isShown) })).filter((g) => g.entries.length > 0);
  const few = shown.reduce((sum, g) => sum + g.entries.length, 0) <= OPEN_UP_TO;
  const count = (value: Show) => (value === "all" ? entries.length : value === "look" ? (look?.size ?? 0) : entries.filter((e) => outcomeOf(e) === value).length);

  return (
    <>
      <div id={id} role="search" aria-label="Find students" className="flex scroll-mt-4 flex-wrap items-center gap-3">
        <div className="w-full sm:w-72">
          <Input aria-label="Search students" icon={Search} placeholder="Search name or admission no." maxLength={60} value={search} onChange={(e) => find({ search: e.target.value })} />
        </div>
        <ChipPicker
          small
          label="Show"
          value={show}
          options={SHOWS.flatMap(({ value, label }) => {
            const n = count(value);
            return n > 0 || value === show || value === "all" ? [{ value, label, note: String(n) }] : [];
          })}
          onChange={(value) => find({ show: value as Show })}
        />
      </div>

      {shown.length === 0 && (
        <Card className="flex flex-wrap items-center justify-center gap-3 px-5 py-8 text-sm text-foreground-muted">
          {entries.length === 0 ? "There are no students on this list any more." : "No student matches."}
          {(wanted !== "" || show !== "all") && (
            <button type="button" className={quietButtonClass} onClick={() => find({ search: "", show: "all" })}>
              Show all
            </button>
          )}
        </Card>
      )}
      {shown.map(({ group, entries: mine }) => {
        const open = opened[group.classId] ?? few;
        return <PromotionClass key={group.classId} promotion={promotion} group={group} shown={mine} open={open} onToggle={() => fold(group.classId, !open)} editing={editing} />;
      })}
    </>
  );
}
