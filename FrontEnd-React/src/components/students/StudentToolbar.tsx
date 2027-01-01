import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import type { StudentFilters as Filters } from "../../hooks/useStudentFilters";
import { STUDENT_MARKS } from "../../constants/studentMarks";
import type { AcademicStructure } from "../../types";
import { Button } from "../ui/Button";
import { WithTip } from "../ui/Hint";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { ViewSwitch } from "../ui/ViewSwitch";

/** "all" stands for "no class" / "no section" in the dropdowns (a dropdown cannot show an empty value as picked). */
const ALL = "all";
const MARK_OPTIONS = [{ value: ALL, label: "All students" }, ...STUDENT_MARKS.map((m) => ({ value: m.id as string, label: m.plural as string }))];

/**
 * The row above the students, like the appointments list it is modelled on: a search that takes all the room that is left, the class
 * (with arrows to step to the class before or after it), the section of that class, all students or only the RTE, BPL, hosteler or tuition ones, and the
 * List / Grid switch at the right. Nothing is filtered here: a change goes to the address and the server answers with the matching page
 * (the switch only changes how the answer is drawn). The search box waits until typing stops (300 ms), so a burst of typing is one
 * request. The students come in the server's order (by class and section, then by name): there is no sort to pick. Every control has a
 * fixed width except the search, so nothing moves when a class or a search is set.
 */
export function StudentToolbar({
  filters,
  structure,
  onChange,
}: {
  filters: Filters;
  structure: AcademicStructure;
  onChange: (patch: Partial<Filters>) => void;
}) {
  const [text, setText] = useState(filters.q);
  const typing = useRef(false);
  const timer = useRef<number | undefined>(undefined);

  // Not typing: show what the address says (a link, the back button).
  useEffect(() => {
    if (!typing.current) setText(filters.q);
  }, [filters.q]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function send(q: string) {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => onChange({ q }), 300);
  }

  const classOptions = [
    { value: ALL, label: "All classes" },
    ...structure.classes.map((c) => ({ value: c.id, label: c.name })),
  ];
  // The classes in teaching order, with "all" first: the arrows step through them.
  const steps = ["", ...structure.classes.map((c) => c.id)];
  const at = Math.max(0, steps.indexOf(filters.classId));

  const klass = structure.classes.find((c) => c.id === filters.classId);
  // A class with one section is just the class: the Section box shows only for a class split into two or more.
  const hasSections = !!klass && klass.sections.length > 1;
  const sectionOptions = hasSections
    ? [
        { value: ALL, label: "All sections" },
        ...klass.sections.map((s) => ({ value: s.id, label: `Section ${s.name}` })),
      ]
    : [];

  return (
    <div role="search" aria-label="Find students" className="flex flex-wrap items-center gap-x-3 gap-y-3">
      {/* Takes whatever room the other controls leave, so the row is always full; on a phone it is a row of its own. */}
      <div className="min-w-[14rem] flex-1">
        <Input
          aria-label="Search students by name, admission number or form number"
          icon={Search}
          value={text}
          maxLength={60}
          placeholder="Search by name, admission or form number"
          onFocus={() => (typing.current = true)}
          onBlur={() => (typing.current = false)}
          onChange={(e) => {
            setText(e.target.value);
            send(e.target.value);
          }}
        />
      </div>

      <div className="flex items-center gap-2">
        <WithTip tip="The class before this one.">
          <Button variant="outline" className="px-2.5" aria-label="Previous class" disabled={at <= 0} onClick={() => onChange({ classId: steps[at - 1] })}>
            <ChevronLeft className="size-4" aria-hidden />
          </Button>
        </WithTip>
        <div className="w-52">
          <Select
            id="students-class"
            aria-label="Show the students of a class"
            value={filters.classId || ALL}
            options={classOptions}
            onChange={(id) => onChange({ classId: id === ALL ? "" : id })}
          />
        </div>
        <WithTip tip="The class after this one.">
          <Button variant="outline" className="px-2.5" aria-label="Next class" disabled={at >= steps.length - 1} onClick={() => onChange({ classId: steps[at + 1] })}>
            <ChevronRight className="size-4" aria-hidden />
          </Button>
        </WithTip>
      </div>

      {hasSections && (
        <div className="w-52">
          <Select
            id="students-section"
            aria-label="Show a section of the class"
            value={filters.sectionId || ALL}
            options={sectionOptions}
            onChange={(id) => onChange({ sectionId: id === ALL ? "" : id })}
          />
        </div>
      )}

      <div className="w-44">
        <Select
          id="students-mark"
          aria-label="Show all students or only some"
          value={filters.mark || ALL}
          options={MARK_OPTIONS}
          onChange={(mark) => onChange({ mark: mark === ALL ? "" : (mark as Filters["mark"]) })}
        />
      </div>

      <ViewSwitch label="How to show the students" noun="student" value={filters.view} onChange={(view) => onChange({ view })} />
    </div>
  );
}
