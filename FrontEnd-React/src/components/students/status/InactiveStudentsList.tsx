import { useEffect, useState } from "react";
import { Link } from "react-router";
import { ChevronLeft, ChevronRight, Search, UserCheck, UserX, X } from "lucide-react";
import { useReadOnlyYear } from "../../../hooks/useReadOnlyYear";
import { useGetInactiveQuery, useReactivateStudentsMutation } from "../../../redux/api/studentsApi";
import { getApiError } from "../../../utils/apiErrors";
import { rupees } from "../../../utils/fees";
import { cn } from "../../../utils/helpers";
import { formatMobile, formatMoment, placeLabel } from "../../../utils/students";
import type { InactiveStudent, RelationNeed, RollNumberNeed } from "../../../types";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Input } from "../../ui/Input";
import { Skeleton } from "../../ui/Skeleton";
import { useToast } from "../../ui/toast-context";
import { useAsk } from "../../ui/useAsk";
import { StudentFace } from "../StudentFace";
import { StudentsNotice } from "../StudentsNotice";
import { PlacementDialog } from "./PlacementDialog";
import { RelationDialog } from "./RelationDialog";
import { RollNumberDialog } from "./RollNumberDialog";
import { relationNeeds, rollNumberNeeds } from "./relationNeeds";
import { StudentTags } from "../StudentTags";

const TH = "px-4 py-3 text-left text-[13.5px] font-semibold text-foreground";
const outlineLink =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-foreground shadow-sm transition-all duration-150 hover:border-[#cbd5e1] hover:bg-background focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";

/** The class the student was in, as the list writes it ("Class 5 - A"); of an earlier year, with that year ("Class 8 - A, 2026-2027"). */
const where = (s: InactiveStudent) => {
  if (s.className) return placeLabel({ className: s.className, sectionName: s.sectionName, sectionCount: s.sectionCount });
  return s.last ? `${placeLabel(s.last)}, ${s.last.year}` : "No class";
};

/**
 * The Inactive tab of the Students page (`/school/students?tab=inactive`; it was a page of its own until 2026-11-22): the students who left the school (or were taken out by
 * mistake), kept whole. Each row says who made the student inactive, when and why, and the name opens their page, so their details are
 * there whenever they are needed. **Make active** (one, or every ticked one) puts a student back in their class and section with one
 * click. Nothing is ever deleted. One read of the list; each action is one request, and the lists, the seats and the students' pages
 * are read again where they are on screen.
 */
export function InactiveStudentsList() {
  const { push } = useToast();
  const readOnly = useReadOnlyYear();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Students who have no class in the running year (they left earlier) are asked where to put them first.
  const [placing, setPlacing] = useState<InactiveStudent[] | null>(null);

  // A parent's number another student has: the relation, or another number, is asked first.
  const [relating, setRelating] = useState<{ ids: string[]; needs: RelationNeed[] } | null>(null);
  // A returning student's old roll number is another student's now (given by hand while they were away): their new one is asked first.
  const [rolling, setRolling] = useState<{ ids: string[]; needs: RollNumberNeed[] } | null>(null);

  const listRes = useGetInactiveQuery({ q: q || undefined, page, limit: 20 });
  const [reactivate] = useReactivateStudentsMutation();
  const data = listRes.data?.data;
  const items = data?.items ?? [];
  const chosen = items.filter((s) => ticked.has(s.id));

  // The search waits until typing stops, so a burst of typing is one request.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQ(text.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [text]);

  const toggle = (id: string) =>
    setTicked((now) => {
      const next = new Set(now);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const sure = useAsk();

  /** Asks first; without a class of this year the window that asks for one is the question. */
  function askActive(students: InactiveStudent[]) {
    if (students.some((s) => s.className === null)) setPlacing(students);
    else sure.ask({ say: `${students.length === 1 ? students[0].name : `${students.length} students`} will be active again.`, yes: "Yes, make active" }, () => makeActive(students));
  }

  async function makeActive(students: InactiveStudent[]) {
    if (students.some((s) => s.className === null)) {
      setPlacing(students);
      return;
    }
    setWorking(true);
    setProblem(null);
    try {
      const res = await reactivate({ ids: students.map((s) => s.id) }).unwrap();
      const lost = res.data.rollNumbersLost ?? 0;
      push("success", `${res.message ?? "Active again"}${lost > 0 ? `. ${lost} came back without a roll number (someone else has it now).` : ""}`);
      setTicked(new Set());
    } catch (err) {
      const needs = relationNeeds(err);
      const rolls = rollNumberNeeds(err);
      if (rolls) setRolling({ ids: students.map((s) => s.id), needs: rolls });
      else if (needs) setRelating({ ids: students.map((s) => s.id), needs });
      else setProblem(getApiError(err)?.message ?? "Could not make them active. Please try again.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="space-y-4">
      {problem && <p className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">{problem}</p>}

      {listRes.isLoading ? (
        <Skeleton className="h-64 rounded-2xl" aria-busy="true" />
      ) : listRes.error && !data ? (
        <Card className="flex flex-col items-center gap-3 py-12 text-center">
          <p className="text-sm text-danger">{getApiError(listRes.error)?.message ?? "Could not load the inactive students."}</p>
          <Button variant="outline" onClick={() => listRes.refetch()}>
            Try again
          </Button>
        </Card>
      ) : data && data.total === 0 && !q ? (
        <StudentsNotice
          icon={UserX}
          tone="navy"
          title="No inactive students"
          actions={
            <Link to="/school/students" className={outlineLink}>
              Back to the active students
            </Link>
          }
        >
          <p>When a student leaves, tick them in the Active students list and choose Make inactive. They wait here, whole, and can come back with one click.</p>
        </StudentsNotice>
      ) : (
        <section aria-label="Inactive students" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="w-full sm:max-w-sm">
              <Input aria-label="Search the inactive students" icon={Search} placeholder="Search by name or admission number" value={text} onChange={(e) => setText(e.target.value)} />
            </div>
            {chosen.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-primary-soft/60 px-3 py-2">
                <p className="text-sm font-semibold text-primary-deep">{chosen.length} selected</p>
                <Button variant="outline" size="sm" onClick={() => setTicked(new Set())}>
                  <X className="size-4" aria-hidden />
                  Clear
                </Button>
                <Button size="sm" loading={working} onClick={() => askActive(chosen)}>
                  <UserCheck className="size-4" aria-hidden />
                  Make selected active
                </Button>
              </div>
            )}
          </div>

          {items.length === 0 ? (
            <StudentsNotice icon={Search} tone="navy" title="Nobody matches">
              <p>No inactive student matches &quot;{q}&quot;.</p>
            </StudentsNotice>
          ) : (
            <div className={cn("overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-card transition-opacity", listRes.isFetching && "opacity-70")}>
              <table className="w-full border-collapse text-sm" aria-label="Inactive students">
                <thead className="border-b border-border bg-background">
                  <tr>
                    {!readOnly && (
                      <th scope="col" className="w-10 pl-4">
                        <input
                          type="checkbox"
                          aria-label="Select all students on this page"
                          checked={chosen.length > 0 && chosen.length === items.length}
                          ref={(el) => {
                            if (el) el.indeterminate = chosen.length > 0 && chosen.length < items.length;
                          }}
                          onChange={(e) => setTicked(e.target.checked ? new Set(items.map((s) => s.id)) : new Set())}
                          className="size-4 cursor-pointer accent-primary"
                        />
                      </th>
                    )}
                    <th scope="col" className={TH}>
                      Student
                    </th>
                    <th scope="col" className={cn(TH, "hidden md:table-cell")}>
                      Was in
                    </th>
                    <th scope="col" className={cn(TH, "hidden lg:table-cell")}>
                      Parent
                    </th>
                    <th scope="col" className={cn(TH, "hidden md:table-cell")}>
                      Inactive since
                    </th>
                    {!readOnly && (
                      <th scope="col" className={cn(TH, "text-right")}>
                        <span className="sr-only">Actions</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {items.map((s) => (
                    <tr key={s.id} className={cn("border-t border-surface-muted first:border-t-0", ticked.has(s.id) && "bg-primary-soft/40")}>
                      {!readOnly && (
                        <td className="w-10 pl-4 align-middle">
                          <input type="checkbox" aria-label={`Select ${s.name}`} checked={ticked.has(s.id)} onChange={() => toggle(s.id)} className="size-4 cursor-pointer accent-primary" />
                        </td>
                      )}
                      <td className="px-4 py-3 align-middle">
                        <div className="flex items-center gap-3">
                          <StudentFace gender={s.gender} photo={s.photo} name={s.name} size="sm" />
                          <div className="min-w-0">
                            <Link to={`/school/students/${s.id}`} className="block truncate font-bold text-foreground hover:text-primary-deep focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20">
                              {s.name}
                            </Link>
                            <span className="flex items-center font-mono text-xs font-semibold text-foreground-muted">
                              <span className="truncate">{s.admissionNumber}</span>
                              <StudentTags id={s.id} className="font-sans" />
                            </span>
                            {/* On a phone the class column is hidden: the same line under the name. */}
                            {s.rollNumber != null && s.rollNumberTakenBy && (
                              <span className="block truncate text-xs font-semibold text-warning md:hidden">
                                Roll {s.rollNumber} · now {s.rollNumberTakenBy}'s
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="hidden px-4 py-3 align-middle md:table-cell">
                        <span className="block text-sm font-semibold text-foreground">{where(s)}</span>
                        {s.rollNumber != null &&
                          (s.rollNumberTakenBy ? (
                            // Given to another student by hand while this one is away: Make active asks for a new number (2026-12-27, owner).
                            <span className="block text-xs font-semibold text-warning">
                              Roll {s.rollNumber} · now {s.rollNumberTakenBy}'s
                            </span>
                          ) : (
                            <span className="block text-xs text-foreground-muted">Roll {s.rollNumber}</span>
                          ))}
                      </td>
                      <td className="hidden max-w-[16rem] px-4 py-3 align-middle lg:table-cell">
                        {s.parentName ? (
                          <>
                            <span className="block truncate text-sm font-semibold text-foreground">{s.parentName}</span>
                            {s.parentMobile && <span className="block text-xs text-foreground-muted">{formatMobile(s.parentMobile)}</span>}
                          </>
                        ) : (
                          <span className="text-foreground-muted">No parent</span>
                        )}
                      </td>
                      <td className="hidden max-w-[16rem] px-4 py-3 align-middle md:table-cell">
                        <span className="block text-sm font-semibold text-foreground">{formatMoment(s.inactiveAt)}</span>
                        <span className="block truncate text-xs text-foreground-muted">
                          by {s.inactiveBy.name}
                          {s.reason ? ` · ${s.reason}` : ""}
                        </span>
                        {s.dues && (
                          <span className="block text-xs font-semibold text-danger" title={s.dues.reason}>
                            {`Left with ${rupees(s.dues.amount)} due: ${s.dues.reason}`}
                          </span>
                        )}
                      </td>
                      {!readOnly && (
                        <td className="px-4 py-3 text-right align-middle">
                          <Button variant="outline" size="sm" disabled={working} aria-label={`Make ${s.name} active`} onClick={() => askActive([s])}>
                            <UserCheck className="size-4" aria-hidden />
                            Make active
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {data && data.totalPages > 1 && (
            <nav aria-label="Pages of the inactive students" className="flex items-center justify-between gap-3 text-sm text-foreground-muted">
              <span aria-live="polite">
                Page {data.page} of {data.totalPages} · {data.total} students
              </span>
              <div className="flex items-center gap-1.5">
                <Button variant="outline" className="px-2.5" aria-label="Previous page" disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}>
                  <ChevronLeft className="size-4" aria-hidden />
                </Button>
                <Button variant="outline" className="px-2.5" aria-label="Next page" disabled={data.page >= data.totalPages} onClick={() => setPage(data.page + 1)}>
                  <ChevronRight className="size-4" aria-hidden />
                </Button>
              </div>
            </nav>
          )}
        </section>
      )}
      {sure.dialog}
      {relating && <RelationDialog ids={relating.ids} needs={relating.needs} onClose={() => setRelating(null)} onDone={() => setTicked(new Set())} />}
      {rolling && <RollNumberDialog ids={rolling.ids} needs={rolling.needs} onClose={() => setRolling(null)} onDone={() => setTicked(new Set())} />}
      {placing && <PlacementDialog students={placing} onClose={() => setPlacing(null)} onDone={() => setTicked(new Set())} />}
    </div>
  );
}
