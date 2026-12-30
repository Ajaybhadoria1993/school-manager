import { useState } from "react";
import { useSearchParams } from "react-router";
import { Eye, FilePen, MailOpen, Search } from "lucide-react";
import { LetterDialog } from "../../components/letters/LetterDialog";
import { MakeLetterDialog } from "../../components/letters/MakeLetterDialog";
import { StudentAvatar } from "../../components/students/StudentAvatar";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { StudentsNotice } from "../../components/students/StudentsNotice";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { PageTabs } from "../../components/ui/PageTabs";
import { Select } from "../../components/ui/Select";
import { Skeleton } from "../../components/ui/Skeleton";
import { TabPanel } from "../../components/ui/TabPanel";
import { LETTER_NAMES } from "../../constants/letters";
import { useCan } from "../../hooks/useCan";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { useGetLettersQuery } from "../../redux/api/lettersApi";
import type { Letter, LetterKind, LetterPerson } from "../../types";
import { formatDay } from "../../utils/academicYear";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";

type Who = "all" | "teachers" | "staff";
type Status = "all" | "missing" | "given" | "noExperience" | "experience";
const STATUS_OPTIONS: { value: Status; label: string }[] = [
  { value: "all", label: "All letters" },
  { value: "missing", label: "Joining letter not given" },
  { value: "given", label: "Joining letter given" },
  { value: "noExperience", label: "Experience letter not given" },
  { value: "experience", label: "Experience letter given" },
];
const WHO: Record<Who, (p: LetterPerson) => boolean> = {
  all: () => true,
  teachers: (p) => p.type === "teacher" || p.alsoTeaches,
  staff: (p) => p.type === "staff",
};
/** "Not given" counts those who can be waiting for one: a joining letter those who work here, an experience letter those who left. */
const STATUS: Record<Status, (p: LetterPerson) => boolean> = {
  all: () => true,
  missing: (p) => p.working && !p.joining,
  given: (p) => !!p.joining,
  noExperience: (p) => !p.working && !p.experience && p.worksIn.length === 0,
  experience: (p) => !!p.experience,
};
const TH = "whitespace-nowrap px-4 py-3 text-left text-[13.5px] font-semibold text-foreground";

type Open = { make: { kind: LetterKind; person: LetterPerson } } | { view: { id: string; made?: Letter } } | null;

/**
 * Letters (`/letters`, docs/letters.md): every teacher and staff member in one list with the letters they have. A joining letter is made for a person
 * who works here and has none; an experience letter for one who has left. Each can be opened, downloaded and, if wrong, cancelled. The whole list comes
 * in one request, with the templates a new letter starts from; the filters and the search work on it.
 */
export default function LettersPage() {
  // A year that is over is only looked at (the server refuses changes too).
  const readOnly = useReadOnlyYear();
  const mayMake = useCan()("letters.manage") && !readOnly;
  const res = useGetLettersQuery(undefined, { refetchOnMountOrArgChange: true });
  const [who, setWho] = useState<Who>("all");
  const [status, setStatus] = useState<Status>("all");
  const [search, setSearch] = useState("");
  const [chosen, setOpen] = useState<Open>(null);
  const [params, setParams] = useSearchParams();

  const data = res.data?.data;
  const people = data?.people ?? [];
  // "?experience=<teacher or staff id>" (the Teacher page, once somebody left): their letter, or the window that makes it.
  const asked = params.get("experience");
  const left = asked ? people.find((p) => !p.working && (p.teacherId === asked || p.id === asked)) : undefined;
  const fromAddress: Open = !left ? null : left.experience ? { view: { id: left.experience.id } } : mayMake && left.worksIn.length === 0 ? { make: { kind: "experience", person: left } } : null;
  const open = chosen ?? fromAddress;
  /** Closes the window; the address forgets who was asked for, so a reload does not open it again. */
  const close = () => {
    setOpen(null);
    if (asked) setParams({}, { replace: true });
  };
  const word = search.trim().toLowerCase();
  const shown = people.filter((p) => WHO[who](p) && STATUS[status](p) && p.name.toLowerCase().includes(word));
  const count = (k: Who) => people.filter(WHO[k]).length;

  const cell = (p: LetterPerson, kind: LetterKind) => {
    const letter = p[kind];
    const name = LETTER_NAMES[kind].toLowerCase();
    if (letter) {
      return (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="flex items-center gap-2">
            <Badge tone="success">Given</Badge>
            <span className="whitespace-nowrap text-xs text-foreground-muted">{formatDay(letter.issuedOn)}</span>
          </span>
          <Button variant="ghost" size="sm" aria-label={`View ${name} of ${p.name}`} onClick={() => setOpen({ view: { id: letter.id } })}>
            <Eye className="size-4" aria-hidden />
            View
          </Button>
        </div>
      );
    }
    // A joining letter is for a person who works here, an experience letter for one who left.
    const possible = kind === "joining" ? p.working : !p.working;
    if (kind === "experience" && !possible) return <span className="text-foreground-muted">-</span>;
    // Left here, but still on another board or branch: the letter waits until they leave that too (2026-12-29).
    if (kind === "experience" && p.worksIn.length > 0) return <span className="text-foreground-muted">Still works in {p.worksIn.join(", ")}</span>;
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Badge tone={possible ? "warning" : "neutral"}>Not given</Badge>
        {possible && mayMake && (
          <Button variant="secondary" size="sm" aria-label={`Make ${name} for ${p.name}`} onClick={() => setOpen({ make: { kind, person: p } })}>
            <FilePen className="size-4" aria-hidden />
            Make
          </Button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <StudentFormHeader title="Letters" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />

      {res.isLoading ? (
        <Skeleton className="h-48 rounded-2xl" />
      ) : !data ? (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the letters."}</p>
          <Button variant="outline" onClick={() => res.refetch()}>
            Try again
          </Button>
        </Card>
      ) : people.length === 0 ? (
        <StudentsNotice icon={MailOpen} tone="primary" title="No teachers or staff yet">
          <p>Add a teacher or a staff member to make their letters.</p>
        </StudentsNotice>
      ) : (
        <>
          <PageTabs
            label="Whose letters to show"
            value={who}
            onChange={setWho}
            tabs={[
              { id: "all", label: "All", count: count("all") },
              { id: "teachers", label: "Teachers", count: count("teachers") },
              { id: "staff", label: "Staff", count: count("staff") },
            ]}
          />
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-56 flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-foreground-muted" aria-hidden />
              <Input aria-label="Search by name" placeholder="Search by name" className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <div className="w-60">
              <span id="letters-status-label" className="sr-only">
                Which letters
              </span>
              <Select id="letters-status" value={status} options={STATUS_OPTIONS} onChange={(v) => setStatus(v as Status)} />
            </div>
          </div>
          <TabPanel tab={who}>
            {shown.length === 0 ? (
              <p className="rounded-2xl border border-border bg-surface px-4 py-10 text-center text-sm text-foreground-muted">Nobody matches.</p>
            ) : (
              <Card className="relative overflow-x-auto">
                <table aria-label="Teachers and staff" className="w-full min-w-[52rem] border-collapse text-sm">
                  <thead className="border-b border-border bg-background">
                    <tr>
                      <th scope="col" className={TH}>
                        Name
                      </th>
                      <th scope="col" className={TH}>
                        Kind
                      </th>
                      <th scope="col" className={TH}>
                        Joining letter
                      </th>
                      <th scope="col" className={TH}>
                        Experience letter
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((p) => (
                      <tr key={p.key} className="border-t border-surface-muted align-middle first:border-t-0">
                        <th scope="row" className="px-4 py-3 text-left font-normal">
                          <div className="flex items-center gap-3">
                            <StudentAvatar name={p.name} seed={p.id} size="sm" className={cn(!p.working && "opacity-60 grayscale")} />
                            <div className="min-w-0">
                              <span className="flex items-center gap-2">
                                <span data-name className="truncate font-bold text-foreground">
                                  {p.name}
                                </span>
                                {!p.working && <Badge>Left</Badge>}
                              </span>
                              <span className="block truncate text-xs text-foreground-muted">{p.post}</span>
                            </div>
                          </div>
                        </th>
                        <td className="whitespace-nowrap px-4 py-3 text-foreground-secondary">{p.type === "teacher" ? "Teacher" : p.alsoTeaches ? "Staff, teaches" : "Staff"}</td>
                        <td className="px-4 py-3">{cell(p, "joining")}</td>
                        <td className="px-4 py-3">{cell(p, "experience")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
          </TabPanel>
        </>
      )}

      {open && "make" in open && data && (
        <MakeLetterDialog
          kind={open.make.kind}
          person={open.make.person}
          schoolName={data.schoolName}
          template={data.templates[open.make.kind]}
          onClose={close}
          onMade={(letter) => (setOpen({ view: { id: letter.id, made: letter } }), asked && setParams({}, { replace: true }))}
        />
      )}
      {open && "view" in open && <LetterDialog id={open.view.id} made={open.view.made} mayCancel={mayMake} onClose={close} />}
    </div>
  );
}
