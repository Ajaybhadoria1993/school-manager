import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { School, Search } from "lucide-react";
import { useSearchMyStudentsQuery } from "../../../redux/api/classroomApi";
import type { MyClass } from "../../../types";
import { unitKeyOf } from "../../../utils/teacherDay";
import { StudentAvatar } from "../../students/StudentAvatar";
import { Input } from "../../ui/Input";
import { StudentTags } from "../../students/StudentTags";

const heading = "px-3 pb-1 pt-2 text-xs font-bold uppercase tracking-wide text-foreground-muted";
const row = "flex items-center gap-3 rounded-xl px-3 py-2 hover:bg-primary-soft focus-visible:bg-primary-soft focus-visible:outline-none";

/**
 * The search on a teacher's home: their own classes (by name or subject, from what the page already has) and the students of those classes
 * (by name, roll or admission number, asked of the server a moment after the typing stops). A result opens it in My class.
 */
export function TeacherSearch({ classes, compact = false }: { classes: readonly MyClass[]; /** Lower, for the top bar. */ compact?: boolean }) {
  const [term, setTerm] = useState("");
  const [asked, setAsked] = useState("");
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const typed = term.trim();

  useEffect(() => {
    const timer = setTimeout(() => setAsked(typed), 300);
    return () => clearTimeout(timer);
  }, [typed]);

  const search = useSearchMyStudentsQuery(asked, { skip: !asked });
  // Only the answer to what is in the box now: never the students of an earlier word.
  const found = asked === typed ? search.currentData?.data : undefined;
  const word = typed.toLowerCase();
  const matching = word ? classes.filter((c) => c.label.toLowerCase().includes(word) || c.subjects.some((s) => s.name.toLowerCase().includes(word))) : [];

  return (
    <div
      ref={box}
      className="relative"
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
      onBlur={(e) => {
        if (!box.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <Input
        type="search"
        aria-label="Search a student or class"
        placeholder="Search a student by name, roll or admission number, or a class"
        icon={Search}
        maxLength={60}
        autoComplete="off"
        value={term}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setTerm(e.target.value);
          setOpen(true);
        }}
        className={compact ? "h-10 rounded-xl bg-surface-muted/60" : "h-12 rounded-xl text-[15px] shadow-card"}
      />
      {open && typed && (
        <div role="region" aria-label="Search results" className="absolute inset-x-0 top-full z-30 mt-2 max-h-96 overflow-y-auto rounded-2xl border border-border bg-surface p-2 shadow-float">
          {matching.length > 0 && (
            <>
              <p className={heading}>Classes</p>
              <ul>
                {matching.map((c) => (
                  <li key={unitKeyOf(c)}>
                    <Link to={`/my-class?class=${unitKeyOf(c)}`} className={row}>
                      <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-deep">
                        <School className="size-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-bold text-foreground">{c.label}</span>
                        <span className="block truncate text-xs text-foreground-muted">{c.subjects.map((s) => s.name).join(", ")}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className={heading}>Students</p>
          {!found ? (
            <p className="px-3 py-2 text-sm text-foreground-muted">{search.isError && asked === typed ? "Could not search" : "Searching…"}</p>
          ) : found.items.length === 0 ? (
            <p className="px-3 py-2 text-sm text-foreground-muted">No student matches</p>
          ) : (
            <ul>
              {found.items.map((s) => (
                <li key={s.id}>
                  <Link to={`/my-class?class=${unitKeyOf(s)}&student=${s.id}`} className={row}>
                    <StudentAvatar name={s.name} seed={s.admissionNumber} />
                    <span className="min-w-0">
                      <span className="block text-sm font-bold text-foreground">{s.name}<StudentTags id={s.id} /></span>
                      <span className="block truncate text-xs text-foreground-muted">{[s.classLabel, s.rollNumber !== null ? `Roll ${s.rollNumber}` : null, s.admissionNumber].filter(Boolean).join(" · ")}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {found?.more && <p className="px-3 py-1.5 text-xs text-foreground-muted">More students match: type more</p>}
        </div>
      )}
    </div>
  );
}
