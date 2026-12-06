import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { MessageSquarePlus, MessagesSquare, Phone, Search } from "lucide-react";
import { InquiryDialog } from "../../components/inquiries/InquiryDialog";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { StudentsNotice } from "../../components/students/StudentsNotice";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { PageTabs } from "../../components/ui/PageTabs";
import { Skeleton } from "../../components/ui/Skeleton";
import { INQUIRY_TONE } from "../../constants/inquiries";
import { useCanWriteInquiries } from "../../hooks/useCan";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { useGetInquiriesQuery } from "../../redux/api/inquiriesApi";
import type { InquiryQuery, InquirySummary } from "../../types";
import { formatDay } from "../../utils/academicYear";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";

/** The tab is the address's `?show=`: a reload and the Back button keep it. */
type Show = "open" | "today" | "late" | "admitted" | "closed" | "all";
const QUERY: Record<Show, InquiryQuery> = {
  open: { status: "open" },
  today: { due: "today" },
  late: { due: "overdue" },
  admitted: { status: "admitted" },
  closed: { status: "not_interested" },
  all: {},
};
const SHOWS = Object.keys(QUERY) as Show[];
const TH = "whitespace-nowrap px-4 py-3 text-left text-[13.5px] font-semibold text-foreground";

const followUpOf = (i: InquirySummary) => {
  if (!i.nextFollowUp) return <span className="text-foreground-muted">-</span>;
  return <span className={cn("whitespace-nowrap", i.overdue && "font-semibold text-danger")}>{formatDay(i.nextFollowUp)}</span>;
};

/**
 * Inquiries (`/inquiries`, docs/inquiries.md): every family that asked about admission. The receptionist writes each one down and rings the families
 * again on the day she set; the admin and the principal only read them. The tabs are the work to do (open, to ring today, late) and where each ended (admitted, not
 * interested). One request brings the page, with the numbers on the tabs; the search asks the server once the typing has stopped.
 */
export default function InquiriesPage() {
  const readOnly = useReadOnlyYear();
  const mayWrite = useCanWriteInquiries() && !readOnly;
  const [params, setParams] = useSearchParams();
  const asked = params.get("show");
  const show: Show = SHOWS.includes(asked as Show) ? (asked as Show) : "open";
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [writing, setWriting] = useState(false);
  const word = useDebouncedValue(search.trim(), 300);
  const res = useGetInquiriesQuery({ ...QUERY[show], search: word || undefined, page }, { refetchOnMountOrArgChange: true });
  const data = res.data?.data;
  const counts = data?.counts;
  const items = data?.items ?? [];
  const open = (to: Show) => {
    setPage(1);
    setParams(to === "open" ? {} : { show: to }, { replace: true });
  };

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
        label="Which inquiries to show"
        value={show}
        onChange={open}
        tabs={[
          { id: "open", label: "Open", count: counts?.open },
          { id: "today", label: "Ring today", count: counts?.dueToday },
          { id: "late", label: "Late", count: counts?.overdue },
          { id: "admitted", label: "Admitted", count: counts?.byStatus.admitted },
          { id: "closed", label: "Not interested", count: counts?.byStatus.not_interested },
          { id: "all", label: "All", count: counts?.all },
        ]}
      />

      <div className="relative min-w-56 max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-foreground-muted" aria-hidden />
        <Input
          aria-label="Search inquiries"
          placeholder="Parent, child, mobile or number"
          className="pl-9"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </div>

      {res.isLoading ? (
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
          title={word ? "Nobody matches" : counts?.all ? "Nothing here" : "No inquiry yet"}
          actions={!word && !counts?.all && mayWrite ? <Button onClick={() => setWriting(true)}>New inquiry</Button> : undefined}
        >
          {!word && !counts?.all && <p>Write down each family that asks about admission, so the school can ring them back.</p>}
        </StudentsNotice>
      ) : (
        <>
          <Card className="relative overflow-x-auto">
            <table aria-label="Inquiries" className="w-full min-w-[56rem] border-collapse text-sm">
              <thead className="border-b border-border bg-background">
                <tr>
                  {["Number", "Child", "Parent", "Class", "Ring again", "Status"].map((h) => (
                    <th key={h} scope="col" className={TH}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((i) => (
                  <tr key={i.id} className="border-t border-surface-muted align-middle first:border-t-0">
                    <td className="whitespace-nowrap px-4 py-3 text-foreground-secondary">{i.number}</td>
                    <th scope="row" className="px-4 py-3 text-left font-normal">
                      <Link to={`/inquiries/${i.id}`} className="block min-w-0 font-bold text-foreground hover:text-primary">
                        {i.childName}
                      </Link>
                      <span className="block truncate text-xs text-foreground-muted">{formatDay(i.createdAt.slice(0, 10))}{i.session ? ` · ${i.session}` : ""}</span>
                    </th>
                    <td className="px-4 py-3">
                      <span className="block font-medium text-foreground">{i.parentName}</span>
                      <a href={`tel:${i.mobile}`} className="inline-flex items-center gap-1 text-xs text-foreground-muted hover:text-primary">
                        <Phone className="size-3" aria-hidden />
                        {i.mobile}
                      </a>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-foreground-secondary">{i.className ?? "-"}</td>
                    <td className="px-4 py-3">{followUpOf(i)}</td>
                    <td className="px-4 py-3">
                      <Badge tone={INQUIRY_TONE[i.status]}>{i.statusLabel}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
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

      {writing && <InquiryDialog onClose={() => setWriting(false)} />}
    </div>
  );
}
