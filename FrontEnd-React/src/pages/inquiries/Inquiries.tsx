import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Download, MessageSquarePlus, MessagesSquare, Pencil, Phone, Search } from "lucide-react";
import { InquiryDialog } from "../../components/inquiries/InquiryDialog";
import { PersonInquiryDialog } from "../../components/inquiries/PersonInquiryDialog";
import { ThankButton } from "../../components/inquiries/ThankOnWhatsApp";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { StudentsNotice } from "../../components/students/StudentsNotice";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { DateTabs } from "../../components/ui/DateTabs";
import { Input } from "../../components/ui/Input";
import { PageTabs } from "../../components/ui/PageTabs";
import { Skeleton } from "../../components/ui/Skeleton";
import { INQUIRY_TONE, isOpenInquiry, PERSON_KIND_TEXT } from "../../constants/inquiries";
import { useCanWriteInquiries } from "../../hooks/useCan";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { useGetInquiriesQuery, useGetPeopleQuery } from "../../redux/api/inquiriesApi";
import { useDownloadSheetMutation } from "../../redux/api/studentsApi";
import type { DateRange, InquiryKind, InquiryKindCounts, InquirySummary, PersonInquiry, PersonKind } from "../../types";
import { formatDay } from "../../utils/academicYear";
import { getApiError } from "../../utils/apiErrors";
import { dashboardPresets } from "../../utils/dashboardRange";
import { cn } from "../../utils/helpers";
import { todayInIndia } from "../../utils/students";

/** The tab is the address's `?tab=`: a reload and the Back button keep it. */
const KINDS: InquiryKind[] = ["student", "teacher", "staff", "other"];
const TH = "whitespace-nowrap px-4 py-3 text-left text-[13.5px] font-semibold text-foreground";
const TD = "px-4 py-3";

const followUpOf = (i: InquirySummary) => {
  if (!i.nextFollowUp) return <span className="text-foreground-muted">-</span>;
  return <span className={cn("whitespace-nowrap", i.overdue && "font-semibold text-danger")}>{formatDay(i.nextFollowUp)}</span>;
};

const call = (mobile: string) => (
  <a href={`tel:${mobile}`} className="inline-flex items-center gap-1 text-xs text-foreground-muted hover:text-primary">
    <Phone className="size-3" aria-hidden />
    {mobile}
  </a>
);

function Head({ cells }: { cells: string[] }) {
  return (
    <thead className="border-b border-border bg-background">
      <tr>
        {cells.map((h) => (
          <th key={h} scope="col" className={TH}>
            {h}
          </th>
        ))}
      </tr>
    </thead>
  );
}

/** The families who asked about admission: who came, for which child and class, when to ring them again. */
function FamilyRows({ items, mayWrite }: { items: InquirySummary[]; mayWrite: boolean }) {
  return (
    <table aria-label="Student inquiries" className="w-full min-w-[56rem] border-collapse text-sm">
      <Head cells={["Number", "Child", "Parent who came", "Class", "Ring again", "Status", ...(mayWrite ? [""] : [])]} />
      <tbody>
        {items.map((i) => (
          <tr key={i.id} className="border-t border-surface-muted align-middle first:border-t-0">
            <td className={cn(TD, "whitespace-nowrap text-foreground-secondary")}>{i.number}</td>
            <th scope="row" className={cn(TD, "text-left font-normal")}>
              <Link to={`/inquiries/${i.id}`} className="block min-w-0 font-bold text-foreground hover:text-primary">
                {i.childName}
              </Link>
              <span className="block truncate text-xs text-foreground-muted">
                {formatDay(i.createdAt.slice(0, 10))}
                {i.session ? ` · ${i.session}` : ""}
              </span>
            </th>
            <td className={TD}>
              <span className="block font-medium text-foreground">{i.parentName}</span>
              {call(i.mobile)}
            </td>
            <td className={cn(TD, "whitespace-nowrap text-foreground-secondary")}>{i.className ?? "-"}</td>
            <td className={TD}>{followUpOf(i)}</td>
            <td className={TD}>
              <Badge tone={INQUIRY_TONE[i.status]}>{i.statusLabel}</Badge>
            </td>
            {mayWrite && (
              <td className={cn(TD, "text-right")}>
                {isOpenInquiry(i.status) && <ThankButton small to={{ id: i.id, name: i.parentName, mobile: i.mobile }} />}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Teachers, staff or anyone else who came: who, what for, their resume, and a note. */
function PeopleRows({ kind, items, onEdit }: { kind: PersonKind; items: PersonInquiry[]; onEdit?: (p: PersonInquiry) => void }) {
  const [download] = useDownloadSheetMutation();
  const text = PERSON_KIND_TEXT[kind];
  return (
    <table aria-label={`${text.tab} inquiries`} className="w-full min-w-[52rem] border-collapse text-sm">
      <Head cells={["Name", text.wants, "Resume", "Note", ...(onEdit ? [""] : [])]} />
      <tbody>
        {items.map((p) => (
          <tr key={p.id} className="border-t border-surface-muted align-middle first:border-t-0">
            <th scope="row" className={cn(TD, "text-left font-normal")}>
              <span className="block font-bold text-foreground">{p.name}</span>
              {call(p.mobile)}
              <span className="block text-xs text-foreground-muted">Came on {formatDay(p.createdAt.slice(0, 10))}</span>
            </th>
            <td className={cn(TD, "text-foreground-secondary")}>{p.wants ?? "-"}</td>
            <td className={TD}>
              {p.resume ? (
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Download the resume of ${p.name}`}
                  onClick={() => void download({ url: `/inquiries/people/${p.id}/resume/file`, fallbackName: p.resume?.name ?? "resume" })}
                >
                  <Download className="size-4" aria-hidden />
                  Resume
                </Button>
              ) : (
                <span className="text-foreground-muted">-</span>
              )}
            </td>
            <td className={cn(TD, "max-w-72 text-foreground-secondary")}>
              <span className="line-clamp-2">{p.notes ?? "-"}</span>
            </td>
            {onEdit && (
              <td className={cn(TD, "whitespace-nowrap text-right")}>
                <ThankButton small to={{ id: p.id, name: p.name, mobile: p.mobile, person: true }} />
                <Button variant="ghost" size="sm" aria-label={`Change ${p.name}`} onClick={() => onEdit(p)}>
                  <Pencil className="size-4" aria-hidden />
                </Button>
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Inquiries (`/inquiries`, docs/inquiries.md). Four tabs (2026-12-08, the owner: "simple student teacher staff or others"): the families who asked
 * about admission, and the teachers, staff and anyone else who came, kept so the school can call them later. The receptionist writes them; the admin
 * and the principal only read. One request brings a tab with the numbers of all four; the search asks the server once the typing has stopped.
 */
export default function InquiriesPage() {
  const readOnly = useReadOnlyYear();
  const mayWrite = useCanWriteInquiries() && !readOnly;
  const [params, setParams] = useSearchParams();
  const asked = params.get("tab");
  const kind: InquiryKind = KINDS.includes(asked as InquiryKind) ? (asked as InquiryKind) : "student";
  const person = kind === "student" ? null : kind;
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [writing, setWriting] = useState(false);
  const [editing, setEditing] = useState<PersonInquiry | null>(null);
  // The days they came on (2026-12-12); every day until some are chosen.
  const today = todayInIndia();
  const [days, setDays] = useState<DateRange | null>(null);
  const came = days ? { from: days.from, to: days.to > today ? today : days.to } : {};
  const word = useDebouncedValue(search.trim(), 300);
  const families = useGetInquiriesQuery({ search: word || undefined, ...came, page }, { skip: !!person, refetchOnMountOrArgChange: true });
  const people = useGetPeopleQuery({ kind: person ?? "teacher", search: word || undefined, ...came, page }, { skip: !person, refetchOnMountOrArgChange: true });
  const res = person ? people : families;
  const familyData = families.data?.data;
  const peopleData = people.data?.data;
  const data = person ? peopleData : familyData;
  const counts: InquiryKindCounts | undefined = person ? peopleData?.counts : familyData?.counts.kinds;
  const open = (to: InquiryKind) => {
    setPage(1);
    setSearch("");
    setParams(to === "student" ? {} : { tab: to }, { replace: true });
  };
  const text = person ? PERSON_KIND_TEXT[person] : null;
  const none = counts ? counts[kind] === 0 : false;

  return (
    <div className="space-y-5">
      <StudentFormHeader
        title="Inquiries"
        crumbs={[{ label: "Dashboard", to: "/dashboard" }]}
        actions={
          mayWrite && (
            <Button onClick={() => setWriting(true)}>
              <MessageSquarePlus className="size-4" aria-hidden />
              New inquiry
            </Button>
          )
        }
      />

      <PageTabs
        label="Who came"
        value={kind}
        onChange={open}
        tabs={[
          { id: "student", label: "Student", count: counts?.student },
          { id: "teacher", label: "Teacher", count: counts?.teacher },
          { id: "staff", label: "Staff", count: counts?.staff },
          { id: "other", label: "Others", count: counts?.other },
        ]}
      />

      <div className="flex flex-wrap items-center gap-3">
        {/* The search first, the days on its right (2026-12-26, the owner). */}
      <div className="relative min-w-56 max-w-sm flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-foreground-muted" aria-hidden />
        <Input
          aria-label="Search inquiries"
          placeholder={person ? `Name, mobile or ${text!.wants.toLowerCase()}` : "Parent, child, mobile or number"}
          className="pl-9"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </div>
        <DateTabs
          label="Days they came"
          range={days}
          today={today}
          presets={dashboardPresets(today)}
          noFuture
          onChange={(next) => {
            setDays(next);
            setPage(1);
          }}
          onAll={() => {
            setDays(null);
            setPage(1);
          }}
        />
      </div>

      {res.isLoading || (res.isFetching && !data) ? (
        <Skeleton className="h-48 rounded-2xl" />
      ) : !data ? (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the inquiries."}</p>
          <Button variant="outline" onClick={() => res.refetch()}>
            Try again
          </Button>
        </Card>
      ) : data.total === 0 ? (
        <StudentsNotice
          icon={MessagesSquare}
          tone="primary"
          title={word ? "Nobody matches" : days && !none ? "Nobody came in these days" : none ? (text ? text.empty : "No inquiry yet") : "Nothing here"}
          actions={!word && none && mayWrite ? <Button onClick={() => setWriting(true)}>New inquiry</Button> : undefined}
        >
          {!word && none && !text && <p>Write down each family that asks about admission, so the school can ring them back.</p>}
        </StudentsNotice>
      ) : (
        <>
          <Card className="relative overflow-x-auto">
            {person && peopleData ? (
              <PeopleRows kind={person} items={peopleData.items} onEdit={mayWrite ? setEditing : undefined} />
            ) : (
              familyData && <FamilyRows items={familyData.items} mayWrite={mayWrite} />
            )}
          </Card>
          {(page > 1 || data.hasMore) && (
            <div className="flex items-center justify-between">
              <Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              <span className="text-sm text-foreground-muted">Page {page}</span>
              <Button variant="outline" size="sm" disabled={!data.hasMore} onClick={() => setPage(page + 1)}>
                Next
              </Button>
            </div>
          )}
        </>
      )}

      {writing && (person ? <PersonInquiryDialog kind={person} onClose={() => setWriting(false)} /> : <InquiryDialog onClose={() => setWriting(false)} />)}
      {editing && <PersonInquiryDialog kind={editing.kind} person={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
