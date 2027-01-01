import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { ChevronRight, Phone } from "lucide-react";
import { TONES } from "../../constants/tones";
import { formatDay } from "../../utils/academicYear";
import { cn } from "../../utils/helpers";
import { avatarTone, formatMobile, genderAge, placeLabel } from "../../utils/students";
import type { StudentRow } from "../../types";
import { Skeleton } from "../ui/Skeleton";
import { MissingBadge } from "./MissingBadge";
import { StudentFace } from "./StudentFace";
import { StudentTags } from "./StudentTags";

const TH = "px-4 py-3 text-left text-[13.5px] font-semibold text-foreground";

/** The class and section as a coloured chip (the colour is the student's, as on their card), with the roll number under it. */
function ClassChip({ student, where, plain }: { student: StudentRow; where: string; plain?: boolean }) {
  const t = TONES[plain ? "primary" : avatarTone(student.admissionNumber)];
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <span className={cn("rounded-lg px-2.5 py-1 text-xs font-bold ring-1 ring-inset", t.chip)}>{where}</span>
      {student.place?.rollNumber != null && <span className="text-xs text-foreground-muted">Roll {student.place.rollNumber}</span>}
    </span>
  );
}

function Parent({ student, callable }: { student: StudentRow; callable?: boolean }) {
  const guardian = student.primaryGuardian;
  if (!guardian) return <span className="text-foreground-muted">No parent</span>;
  return (
    <span className="block min-w-0">
      <span className="block truncate text-sm font-semibold text-foreground">
        {guardian.name} <span className="font-normal text-foreground-muted">({guardian.relation})</span>
      </span>
      {guardian.mobile &&
        (callable ? (
          <a href={`tel:${guardian.mobile}`} className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
            <Phone className="size-3" aria-hidden />
            {formatMobile(guardian.mobile)}
          </a>
        ) : (
          <span className="mt-0.5 flex items-center gap-1 text-xs text-foreground-muted">
            <Phone className="size-3" aria-hidden />
            {formatMobile(guardian.mobile)}
          </span>
        ))}
    </span>
  );
}

/** The tick boxes of the table: which students are chosen, and how a tick (one row, or the whole page) changes that. */
export interface TableSelection {
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onToggleAll: (on: boolean) => void;
}

const NAME = "block max-w-full truncate text-left font-bold text-foreground hover:text-primary-deep focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";

/**
 * The students of this page as a table (the page the server sent; nothing is sorted or filtered here). A row opens the student: the
 * name is the real link (for the keyboard and a new tab), and a click anywhere else on the row follows it. On a phone the table keeps
 * one column, the student, and shows the class and the parent under the name, so the page never scrolls sideways.
 *
 * With `onOpen` (a teacher's My class, 2026-12-03) a row does that instead of going to the school's student page, and the name is a button.
 * `classLabel`: what to call the class when every student shown is of one (a teacher's My class: no letter for a class with one section).
 */
export function StudentTable({
  students,
  loading,
  selection,
  onOpen,
  classLabel,
  boxed = false,
  toolbar,
  empty,
}: {
  students: StudentRow[];
  loading?: boolean;
  selection?: TableSelection;
  onOpen?: (student: StudentRow) => void;
  classLabel?: string;
  /** My class's look (2026-12-05): one colour of class chip, a parent's number to ring, and the arrow in a box. */
  boxed?: boolean;
  /** The page's own bar (its search), inside the table's card. */
  toolbar?: ReactNode;
  /** Said in place of the table when there is no student to show (the bar stays). */
  empty?: string;
}) {
  const navigate = useNavigate();
  const chosen = selection ? students.filter((s) => selection.selected.has(s.id)).length : 0;
  const open = (student: StudentRow) => (onOpen ? onOpen(student) : navigate(`/school/students/${student.id}`));
  const where = (student: StudentRow) => classLabel ?? placeLabel(student.place);

  return (
    <div className={cn("overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-card transition-opacity", loading && "opacity-70")}>
      {toolbar && <div className="border-b border-border px-4 py-3">{toolbar}</div>}
      {empty && students.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-foreground-muted">{empty}</p>
      ) : (
      <table className="w-full border-collapse text-sm" aria-label="Students" aria-busy={loading || undefined}>
        <thead className="border-b border-border bg-background">
          <tr>
            {selection && (
              <th scope="col" className="w-10 pl-4">
                <input
                  type="checkbox"
                  aria-label="Select all students on this page"
                  checked={chosen > 0 && chosen === students.length}
                  ref={(el) => {
                    if (el) el.indeterminate = chosen > 0 && chosen < students.length;
                  }}
                  onChange={(e) => selection.onToggleAll(e.target.checked)}
                  className="size-4 cursor-pointer accent-primary"
                />
              </th>
            )}
            <th scope="col" className={TH}>
              Student
            </th>
            <th scope="col" className={cn(TH, "hidden md:table-cell")}>
              Class and section
            </th>
            <th scope="col" className={cn(TH, "hidden md:table-cell")}>
              Primary parent
            </th>
            <th scope="col" className={cn(TH, "hidden lg:table-cell")}>
              Admitted
            </th>
            <th scope="col" className="w-10">
              <span className="sr-only">Open</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {students.map((student) => (
            <tr
              key={student.id}
              onClick={(e) => {
                // The name is a link (or a button): let it do its own work instead of going twice.
                if (!(e.target as HTMLElement).closest("a, input, button")) open(student);
              }}
              className={cn("group cursor-pointer border-t border-surface-muted transition-colors first:border-t-0 hover:bg-background", selection?.selected.has(student.id) && "bg-primary-soft/40")}
            >
              {selection && (
                <td className="w-10 pl-4 align-middle">
                  <input
                    type="checkbox"
                    aria-label={`Select ${student.name}`}
                    checked={selection.selected.has(student.id)}
                    onChange={() => selection.onToggle(student.id)}
                    className="size-4 cursor-pointer accent-primary"
                  />
                </td>
              )}
              <td className="px-4 py-3 align-middle">
                <div className="flex items-center gap-3">
                  <StudentFace gender={student.gender} photo={student.photo} name={student.name} size="sm" className={cn("transition-transform duration-200 group-hover:scale-105", boxed && "size-11")} />
                  <div className="min-w-0">
                    {onOpen ? (
                      <button type="button" onClick={() => onOpen(student)} aria-label={`${student.name}, ${student.admissionNumber}, ${where(student)}`} className={NAME}>
                        {student.name}
                      </button>
                    ) : (
                      <Link to={`/school/students/${student.id}`} aria-label={`${student.name}, ${student.admissionNumber}, ${where(student)}`} className={NAME}>
                        {student.name}
                      </Link>
                    )}
                    <span className="flex items-center font-mono text-xs font-semibold text-foreground-muted">
                      <span className="truncate">{student.admissionNumber}</span>
                      <StudentTags id={student.id} className="font-sans" />
                    </span>
                    {student.formNumber ? <span className="block truncate text-xs text-foreground-muted">Form {student.formNumber}</span> : null}
                    {student.missingCount ? (
                      <span className="mt-1 block">
                        <MissingBadge count={student.missingCount} />
                      </span>
                    ) : null}
                    {/* The columns that are hidden on a phone, under the name. */}
                    <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 md:hidden">
                      <span className={cn("rounded-md px-2 py-0.5 text-[11px] font-bold ring-1 ring-inset", TONES[boxed ? "primary" : avatarTone(student.admissionNumber)].chip)}>
                        {where(student)}
                      </span>
                      {student.primaryGuardian && (
                        <span className="truncate text-xs text-foreground-muted">
                          {student.primaryGuardian.name}
                          {student.primaryGuardian.mobile && <> · {formatMobile(student.primaryGuardian.mobile)}</>}
                        </span>
                      )}
                    </span>
                  </div>
                </div>
              </td>
              <td className="hidden px-4 py-3 align-middle md:table-cell">
                <ClassChip student={student} where={where(student)} plain={boxed} />
              </td>
              <td className="hidden max-w-[18rem] px-4 py-3 align-middle md:table-cell">
                <Parent student={student} callable={boxed} />
              </td>
              <td className="hidden px-4 py-3 align-middle lg:table-cell">
                <span className="block text-sm font-semibold text-foreground">{formatDay(student.admissionDate)}</span>
                <span className="block text-xs text-foreground-muted">
                  {genderAge(student.gender, student.dateOfBirth)}
                </span>
              </td>
              <td className="pr-3 text-right align-middle">
                <span aria-hidden className={cn("inline-flex items-center justify-center", boxed && "size-9 rounded-lg border border-border bg-surface group-hover:border-primary/40!")}>
                  <ChevronRight className="size-4 text-foreground-muted/60 transition-transform group-hover:translate-x-0.5" />
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      )}
    </div>
  );
}

/** The table's place while the first page is on its way. */
export function StudentTableSkeleton() {
  return (
    <div className="space-y-px overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-card" aria-busy="true">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <Skeleton key={i} className="h-[4.25rem] rounded-none" />
      ))}
    </div>
  );
}
