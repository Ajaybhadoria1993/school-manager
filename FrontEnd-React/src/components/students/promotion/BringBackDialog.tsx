import { useMemo, useState } from "react";
import { Search, Undo2 } from "lucide-react";
import { Button } from "@heroui/react";
import { useGuardedSave } from "../../../hooks/useGuardedSave";
import { useBringBackMutation, useGetMovedQuery } from "../../../redux/api/studentsApi";
import type { MovedStudent } from "../../../types";
import { plural, sectionedName } from "../../../utils/academics";
import { getApiError } from "../../../utils/apiErrors";
import { useSave } from "../../classes/useSave";
import { AppModal, CancelButton, ModalError } from "../../ui/AppModal";
import { Input } from "../../ui/Input";
import { Select } from "../../ui/Select";
import { Skeleton } from "../../ui/Skeleton";
import { useToast } from "../../ui/toast-context";
import { StudentTags } from "../StudentTags";

const ALL = "all";
const NONE: MovedStudent[] = [];

/**
 * Students who were promoted by mistake, one or a whole class, go back to last year's class and wait there again. What they did since
 * (attendance, fees) goes along, as with any change of class.
 */
export function BringBackDialog({ year, onClose }: { year: string; onClose: () => void }) {
  // As the server has it now, not a copy from a minute ago.
  const { data, isLoading, error: failed } = useGetMovedQuery(undefined, { refetchOnMountOrArgChange: true });
  const [bring] = useBringBackMutation();
  const { push } = useToast();
  const { busy, error, run } = useSave(onClose);
  const [search, setSearch] = useState("");
  const [classId, setClassId] = useState(ALL);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const items = data?.data.items ?? NONE;

  const classes = useMemo(() => {
    const counts = new Map<string, { value: string; name: string; n: number }>();
    for (const { from } of items) counts.set(from.classId, { value: from.classId, name: from.className, n: (counts.get(from.classId)?.n ?? 0) + 1 });
    return [...counts.values()].map((c) => ({ value: c.value, label: `${c.name} (${c.n})` }));
  }, [items]);
  const wanted = search.trim().toLowerCase();
  const shown = items.filter((x) => (classId === ALL || x.from.classId === classId) && (wanted === "" || x.name.toLowerCase().includes(wanted) || x.admissionNumber.toLowerCase().includes(wanted)));
  // One who changed class meanwhile is not sent.
  const chosen = items.filter((x) => ticked.has(x.studentId));
  const allShown = shown.length > 0 && shown.every((x) => ticked.has(x.studentId));
  const { guard, message } = useGuardedSave(chosen.length === 0 ? "Tick the students to bring back." : null, "bring-back-problem");

  const tick = (list: MovedStudent[], on: boolean) =>
    setTicked((now) => {
      const next = new Set(now);
      for (const { studentId } of list) if (on) next.add(studentId);
      else next.delete(studentId);
      return next;
    });

  return (
    <AppModal
      title="Promoted by mistake?"
      icon={Undo2}
      size="lg"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} disabled={busy} />
          <Button
            variant="primary"
            isPending={busy}
            onPress={guard(() =>
              void run(async () => {
                const res = await bring({ studentIds: chosen.map((x) => x.studentId) }).unwrap();
                push("success", res.message ?? "Brought back");
              })
            )}
          >
            {chosen.length > 0 ? `Bring back ${plural(chosen.length, "student")}` : "Bring back"}
          </Button>
        </>
      }
    >
      <p className="text-sm text-foreground-muted">
        They'll go back to the class they came from and wait there until you promote them again. Their attendance and fees for {year} move with them. They'll need a new roll number.
      </p>
      {isLoading ? (
        <Skeleton className="h-48 rounded-xl" />
      ) : failed && !data ? (
        <ModalError message={getApiError(failed)?.message ?? "Could not load the students."} />
      ) : (
        <>
          <div className="flex flex-wrap gap-3">
            <div className="min-w-48 flex-1">
              <Input aria-label="Search students" icon={Search} placeholder="Search name or admission no." maxLength={60} value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <div className="w-full sm:w-56">
              <Select id="bring-back-from" aria-label="Class they came from" value={classId} options={[{ value: ALL, label: `Came from any class (${items.length})` }, ...classes]} onChange={setClassId} />
            </div>
          </div>
          {shown.length === 0 ? (
            <p className="rounded-xl bg-background px-4 py-6 text-center text-sm text-foreground-muted">{items.length === 0 ? `Nobody was promoted into ${year}.` : "No student matches."}</p>
          ) : (
            <div className="overflow-hidden rounded-xl border border-border">
              <label className="flex cursor-pointer items-center gap-3 border-b border-border bg-background px-4 py-2.5 text-sm font-bold text-foreground">
                <input type="checkbox" className="size-4 accent-primary" checked={allShown} onChange={(e) => tick(shown, e.target.checked)} />
                {shown.length === items.length ? `All ${items.length}` : `All ${shown.length} shown`}
                {chosen.length > 0 && <span className="ml-auto text-xs font-semibold text-foreground-muted">{chosen.length} ticked</span>}
              </label>
              <ul aria-label="Students who moved up" className="max-h-72 divide-y divide-surface-muted overflow-y-auto">
                {shown.map((x) => (
                  <li key={x.studentId}>
                    <label className="flex cursor-pointer items-center gap-3 px-4 py-2 text-sm hover:bg-background">
                      <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={ticked.has(x.studentId)} onChange={(e) => tick([x], e.target.checked)} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold text-foreground">{x.name}<StudentTags id={x.studentId} /></span>
                        <span className="block font-mono text-xs text-foreground-muted">{x.admissionNumber}</span>
                      </span>
                      <span className="text-right text-foreground-muted">
                        {sectionedName(x.now.className, x.now.sectionName, x.now.sectionCount)}, back to {x.from.className}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
      {message}
      <ModalError message={error?.message ?? null} />
    </AppModal>
  );
}
