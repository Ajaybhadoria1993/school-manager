import { useState } from "react";
import { useSearchParams } from "react-router";
import { ListOrdered, Save, Search } from "lucide-react";
import { MAX_ROLL_NUMBER, MESSAGES } from "../../constants/students";
import { useGetExamRosterQuery, useSaveRollNumbersMutation } from "../../redux/api/examsApi";
import type { ExamDetail, ExamRoster, RosterRow } from "../../types";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { sectionedName } from "../../utils/academics";
import { getApiError } from "../../utils/apiErrors";
import { StudentPager } from "../students/StudentPager";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { SearchSelect } from "../ui/SearchSelect";
import { Select } from "../ui/Select";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";
import { LeaveGuard } from "../ui/LeaveGuard";
import { StudentTags } from "../students/StudentTags";

const ALL = "all";
/** Children on one page of the table. */
const PAGE = 50;
/** The highest roll number a school gives (the server's MAX_ROLL_NUMBER). */
const MAX_ROLL = MAX_ROLL_NUMBER;
/**
 * What a number box holds when it has text it cannot read (like "1e"): the browser then reports an empty value, which Save would take as "clear
 * this child's roll number" (code review, 2026-12-17). This stands in for it: it is not a number, so Save refuses it under the box.
 */
const UNREADABLE = "not a number";

const countOf = (n: number) => `${n} ${n === 1 ? "child" : "children"}`;

/**
 * Exam > Students (2026-11-27; All and the class chips 2026-12-03, user: "kitne student hain jinka exam hai, All mein sab student, aur class wise
 * filter; roll number nahi hai to roll number de doon, wahi rahega"): every child of the exam's classes, read once. The Class dropdown (on one line
 * with the exam and the search, 2026-12-04; it was a chip per class) narrows to one class (and a class with two or more sections to one of them),
 * each with their roll number (a box: given, changed or cleared here; Number the rest gives
 * the children shown without one the next numbers of their class, A to Z), name and admission number, father's name, class and room. One Save sends
 * the changed numbers; the roll number is the child's own in their class (the admission's).
 */
export function ExamStudents({ exam, examPicker }: { exam: ExamDetail; examPicker: React.ReactNode }) {
  const res = useGetExamRosterQuery(exam.id);
  const roster = res.currentData?.data;

  if (!roster) {
    return (
      <div className="space-y-4">
        {examPicker}
        {res.isFetching ? <Skeleton className="h-64 rounded-2xl" /> : <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the children."}</Card>}
      </div>
    );
  }
  return <Roster key={exam.id} examId={exam.id} roster={roster} examPicker={examPicker} />;
}

const matches = (row: RosterRow, search: string) => {
  const q = search.trim().toLowerCase();
  return q === "" || [row.name, row.fatherName ?? "", row.admissionNumber].some((v) => v.toLowerCase().includes(q));
};

function Roster({ examId, roster, examPicker }: { examId: string; roster: ExamRoster; examPicker: React.ReactNode }) {
  const [params, setParams] = useSearchParams();
  const readOnly = useReadOnlyYear();
  const toast = useToast();
  const [save, saving] = useSaveRollNumbersMutation();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  /** What the boxes say where they differ from the saved roll number ("" is none). They stay while the filters change, until saved. */
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<string | null>(null);

  const klass = roster.classes.find((c) => c.id === params.get("class"));
  const sections = klass && klass.sections.length > 1 ? klass.sections : [];
  const section = sections.find((s) => s.id === params.get("section"));
  const inScope = roster.items.filter((row) => (!klass || row.classId === klass.id) && (!section || row.sectionId === section.id));
  const shown = inScope.filter((row) => matches(row, search));
  const totalPages = Math.max(1, Math.ceil(shown.length / PAGE));
  const current = Math.min(page, totalPages);
  const onPage = shown.slice((current - 1) * PAGE, current * PAGE);

  const boxOf = (row: RosterRow) => drafts[row.id] ?? (row.rollNumber === null ? "" : String(row.rollNumber));
  const valueOf = (row: RosterRow): number | null => (boxOf(row).trim() === "" ? null : Number(boxOf(row)));
  const changed = roster.items.filter((row) => valueOf(row) !== row.rollNumber);
  const sectionCount = new Map(roster.classes.map((c) => [c.id, c.sections.length]));
  const placeOf = (row: RosterRow) => sectionedName(row.className, row.sectionName, sectionCount.get(row.classId) ?? 0);
  /** A roll number is the child's own in their class, or their section of it. */
  const unitOf = (row: RosterRow) => `${row.classId}:${row.sectionId ?? ""}`;

  const keep = (changes: Record<string, string | null>) => {
    setPage(1);
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [key, value] of Object.entries(changes)) {
        if (value === null) next.delete(key);
        else next.set(key, value);
      }
      return next;
    });
  };

  function type(row: RosterRow, value: string) {
    setDrafts((all) => ({ ...all, [row.id]: value }));
    setProblems((all) => {
      const next = { ...all };
      delete next[row.id];
      return next;
    });
  }

  /** The children shown (the class or section chosen) with no number get the next ones of their own class or section, A to Z by name. */
  function numberTheRest() {
    const next: Record<string, string> = { ...drafts };
    const units = new Map<string, RosterRow[]>();
    for (const row of inScope) units.set(unitOf(row), [...(units.get(unitOf(row)) ?? []), row]);
    for (const rows of units.values()) {
      let top = Math.max(0, ...rows.map((r) => valueOf(r) ?? 0).filter((n) => Number.isFinite(n)));
      for (const row of rows.filter((r) => boxOf(r).trim() === "").sort((a, b) => a.name.localeCompare(b.name))) {
        if (top >= MAX_ROLL) break;
        top += 1;
        next[row.id] = String(top);
      }
    }
    setDrafts(next);
  }

  /** What is wrong, under each child's box; a child who is not on the screen is also named above the table. */
  function report(found: Record<string, string>) {
    setProblems(found);
    const hidden = roster.items.find((row) => found[row.id] && !onPage.some((r) => r.id === row.id));
    if (hidden) setFailed(`${hidden.name}, ${placeOf(hidden)}: ${found[hidden.id]}`);
  }

  async function saveAll() {
    setFailed(null);
    const found: Record<string, string> = {};
    const used = new Set<string>();
    for (const row of roster.items) {
      const value = valueOf(row);
      if (value === null) continue;
      if (!Number.isInteger(value) || value < 1 || value > MAX_ROLL) {
        found[row.id] = MESSAGES.rollNumber;
        continue;
      }
      const key = `${unitOf(row)}:${value}`;
      // Said on the box that was changed, when one of the two already had the number.
      if (used.has(key)) {
        const first = roster.items.find((r) => unitOf(r) === unitOf(row) && valueOf(r) === value)!;
        found[(changed.includes(row) ? row : first).id] = `Roll number ${value} is given twice`;
      } else used.add(key);
    }
    report(found);
    if (Object.keys(found).length > 0 || changed.length === 0) return;
    const rows = changed.map((row) => ({ studentId: row.id, rollNumber: valueOf(row) }));
    try {
      await save({ examId, rows }).unwrap();
      setDrafts({});
      toast.push("success", `${rows.length} roll ${rows.length === 1 ? "number" : "numbers"} saved.`);
    } catch (err) {
      const e = getApiError(err);
      const details = Array.isArray(e?.details) ? (e.details as { path?: string; message?: string }[]) : [];
      const perRow: Record<string, string> = {};
      for (const d of details) {
        const at = /^rows\.(\d+)\./.exec(d.path ?? "");
        if (at && rows[Number(at[1])] && d.message) perRow[rows[Number(at[1])].studentId] = d.message;
      }
      report(perRow);
      if (Object.keys(perRow).length === 0) setFailed(e?.message ?? "Could not save the roll numbers. Please try again.");
    }
  }

  const where = klass ? klass.name : "the exam";
  const withoutRoll = inScope.filter((r) => r.rollNumber === null).length;
  const withoutRoom = inScope.filter((r) => r.rollNumber !== null && r.room === null).length;

  return (
    <div className="space-y-4">
      <LeaveGuard when={changed.length > 0} params={["exam", "tab"]} />
      <div data-filters className="flex flex-wrap items-end gap-x-4 gap-y-2">
        {examPicker}
        <Field id="students-class" label="Class" quiet className="w-full sm:w-64">
          <SearchSelect
            id="students-class"
            value={klass?.id ?? ALL}
            onChange={(id) => keep({ class: id === ALL ? null : id, section: null })}
            options={[
              { value: ALL, label: `All classes · ${roster.items.length}` },
              ...roster.classes.map((c) => ({ value: c.id, label: `${c.name} · ${roster.items.filter((r) => r.classId === c.id).length}` })),
            ]}
          />
        </Field>
        {sections.length > 0 && (
          <Field id="students-section" label="Section" quiet className="w-full sm:w-40">
            <Select
              id="students-section"
              value={section?.id ?? ALL}
              onChange={(id) => keep({ section: id === ALL ? null : id })}
              options={[{ value: ALL, label: "All sections" }, ...sections.map((s) => ({ value: s.id, label: s.name }))]}
            />
          </Field>
        )}
        <Field id="students-search" label="Search" quiet className="w-full sm:w-80">
          <Input
            id="students-search"
            icon={Search}
            placeholder="Name, father's name or admission no."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </Field>
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3">
          <p className="text-sm text-foreground">
            <span className="font-semibold">{countOf(inScope.length)}</span>
            <span className="text-foreground-muted">{` · ${withoutRoll} without a roll number · ${withoutRoom} without a room`}</span>
          </p>
          {!readOnly && roster.items.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={numberTheRest} disabled={!inScope.some((r) => boxOf(r).trim() === "")}>
                <ListOrdered className="size-4" aria-hidden />
                Number the rest
              </Button>
              <Button size="sm" onClick={() => void saveAll()} disabled={changed.length === 0 || saving.isLoading}>
                <Save className="size-4" aria-hidden />
                Save roll numbers
              </Button>
            </div>
          )}
        </div>
        {failed && (
          <p role="alert" className="border-b border-danger-line bg-danger-soft px-5 py-2.5 text-sm font-semibold text-danger">
            {failed}
          </p>
        )}
        {inScope.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm font-semibold text-foreground-muted">{`No children in ${klass ? klass.name : "this exam"} yet`}</p>
        ) : shown.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm font-semibold text-foreground-muted">Nobody matches</p>
        ) : (
          <div className="overflow-x-auto">
            <table aria-label={`Children of ${where}`} className="w-full min-w-[44rem] text-left text-sm">
              <thead className="bg-surface-muted/50">
                <tr className="text-xs font-bold uppercase tracking-wide text-foreground-muted">
                  <th scope="col" className="w-36 px-5 py-3">Roll no.</th>
                  <th scope="col" className="px-4 py-3">Student</th>
                  <th scope="col" className="px-4 py-3">Father&apos;s name</th>
                  {!klass && <th scope="col" className="px-4 py-3">Class</th>}
                  {sections.length > 0 && <th scope="col" className="px-4 py-3">Section</th>}
                  <th scope="col" className="px-4 py-3">Room</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {onPage.map((row) => (
                  <tr key={row.id} className="align-top transition-colors hover:bg-surface-muted/40">
                    <td className="px-5 py-2.5">
                      {readOnly ? (
                        <span className="font-semibold text-foreground">{row.rollNumber ?? "–"}</span>
                      ) : (
                        <>
                          <Input
                            type="number"
                            min={1}
                            max={MAX_ROLL}
                            aria-label={`Roll number of ${row.name}`}
                            placeholder="Give"
                            value={boxOf(row)}
                            aria-invalid={problems[row.id] ? true : undefined}
                            onChange={(e) => type(row, e.target.validity.badInput ? UNREADABLE : e.target.value)}
                            className="w-40"
                          />
                          {problems[row.id] && <p className="mt-1 text-xs font-medium text-danger">{problems[row.id]}</p>}
                        </>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="block font-semibold text-foreground">{row.name}<StudentTags id={row.id} /></span>
                      <span className="block text-xs text-foreground-muted">{row.admissionNumber}</span>
                    </td>
                    <td className="px-4 py-3 text-foreground">{row.fatherName ?? <span className="text-foreground-muted">–</span>}</td>
                    {!klass && <td className="px-4 py-3 text-foreground">{placeOf(row)}</td>}
                    {sections.length > 0 && <td className="px-4 py-3 text-foreground">{row.sectionName ?? "–"}</td>}
                    <td className="px-4 py-3">{row.room ? <span className="font-semibold text-foreground">{row.room}</span> : <span className="text-foreground-muted">–</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {totalPages > 1 && (
          <div className="border-t border-border px-5 py-3">
            <StudentPager page={{ page: current, limit: PAGE, total: shown.length, totalPages, items: onPage }} limit={PAGE} onPage={setPage} compact />
          </div>
        )}
      </Card>
    </div>
  );
}
