import { useState } from "react";
import { ArrowRight, BookOpen, Camera, Check, ClipboardCheck, ClipboardList, FileText, FolderOpen, Inbox, X, type LucideIcon } from "lucide-react";
import { ROLE_LABELS } from "../../components/layout/nav-config";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { PageTabs } from "../../components/ui/PageTabs";
import { Skeleton } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/toast-context";
import { useAsk } from "../../components/ui/useAsk";
import { useAuth } from "../../hooks/useAuth";
import { useDecideRequestMutation, useGetRequestsQuery } from "../../redux/api/requestsApi";
import type { ChangeKind, ChangeRequest, RequestStatus, UserRole } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { decidesRequests } from "../../utils/changeRequests";
import { cn } from "../../utils/helpers";

/** A resume and the targets are not locked since 2026-12-29: their words are for the requests sent before. */
const KIND_WORD: Record<ChangeKind, string> = {
  student_document: "Student document",
  person_document: "Staff document",
  person_resume: "Resume",
  inquiry_resume: "Inquiry resume",
  diary_photo: "CW/HW photo",
  diary_entry: "CW/HW",
  marks: "Marks",
  test_marks: "Class test marks",
  subject_target: "Targets",
  exam_chapters: "Exam syllabus",
};

/** What a request can be about, as the top of the page lists it (2026-12-27, owner: "upar batao kis cheez ki request aati hai"). */
const WHAT_COMES: { kind: ChangeKind; label: string; icon: LucideIcon }[] = [
  { kind: "student_document", label: "Student documents", icon: FileText },
  { kind: "person_document", label: "Teacher and staff documents", icon: FolderOpen },
  { kind: "diary_photo", label: "CW/HW photos", icon: Camera },
  { kind: "marks", label: "Exam marks", icon: ClipboardCheck },
  { kind: "test_marks", label: "Class test marks", icon: ClipboardList },
  { kind: "exam_chapters", label: "Exam syllabus", icon: BookOpen },
];

const STATUS_LOOK: Record<RequestStatus, { label: string; tone: "warning" | "success" | "danger" | "neutral" }> = {
  pending: { label: "Waiting", tone: "warning" },
  approved: { label: "Accepted", tone: "success" },
  declined: { label: "Declined", tone: "danger" },
  used: { label: "Changed", tone: "neutral" },
};

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });

/**
 * Requests (2026-12-08, docs/requests.md, the owner: "admin side ek tab banao Request ka ... sbse latest request top per aaye"): what someone gave
 * once and asks to change, with their reason, who they are and what it is about, the newest on top. **Accept** allows that one change once, and writes the
 * new marks a request for marks carries (2027-01-01);
 * **Decline** keeps it as it is. The school admin sees it, and the principal when the admin allows it.
 */
export default function RequestsPage() {
  const { user } = useAuth();
  const allowed = decidesRequests(user);
  const [status, setStatus] = useState<"pending" | "all">("pending");
  const res = useGetRequestsQuery(status, { skip: !allowed, refetchOnMountOrArgChange: true });
  const data = res.data?.data;

  if (!allowed) {
    return <Card className="px-5 py-12 text-center text-sm font-semibold text-foreground-muted">Only the school admin answers requests.</Card>;
  }

  return (
    <div className="space-y-5">
      <StudentFormHeader title="Requests" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
      {/* What this page is for, at the top (2026-12-27, owner): what a request is, what Accept and Decline do, and what it can be about. */}
      <Card aria-label="What comes here" className="space-y-3 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-deep">
            <Inbox className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="font-bold text-foreground">Requests to change something already given</p>
            <p className="mt-0.5 text-sm text-foreground-muted">
              A teacher or staff member can change these for 15 minutes, then they are locked. To change one after that, they send a request with a reason.{" "}
              <span className="font-semibold text-foreground">Accept</span> lets them change it one time (new marks are saved at once); <span className="font-semibold text-foreground">Decline</span> keeps it as it is.
            </p>
          </div>
        </div>
        <ul aria-label="What a request can be about" className="flex flex-wrap gap-2">
          {WHAT_COMES.map(({ kind, label, icon: Icon }) => {
            const waiting = status === "pending" ? (data?.items.filter((r) => r.kind === kind).length ?? 0) : 0;
            return (
              <li
                key={kind}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold",
                  waiting > 0 ? "border-warning-line bg-warning-soft text-warning" : "border-border bg-surface-muted/60 text-foreground"
                )}
              >
                <Icon className="size-3.5" aria-hidden />
                {label}
                {waiting > 0 && <span className="rounded-full bg-warning px-1.5 text-[10px] font-bold text-white">{waiting}</span>}
              </li>
            );
          })}
        </ul>
      </Card>
      <PageTabs
        label="Which requests"
        value={status}
        onChange={setStatus}
        tabs={[
          { id: "pending", label: "Waiting", count: data?.pending },
          { id: "all", label: "All" },
        ]}
      />
      {!data ? (
        res.error ? (
          <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the requests."}</Card>
        ) : (
          <Skeleton className="h-64 rounded-2xl" />
        )
      ) : data.items.length === 0 ? (
        <Card className="px-5 py-12 text-center text-sm font-semibold text-foreground-muted">{status === "pending" ? "No request is waiting" : "No request yet"}</Card>
      ) : (
        <ul aria-label="Requests" className="space-y-3">
          {data.items.map((r) => (
            <RequestRow key={r.id} request={r} />
          ))}
        </ul>
      )}
    </div>
  );
}

function RequestRow({ request: r }: { request: ChangeRequest }) {
  const [decide, { isLoading }] = useDecideRequestMutation();
  const { push } = useToast();
  const [problem, setProblem] = useState<string | null>(null);
  const sure = useAsk();
  const look = STATUS_LOOK[r.status];
  const role = ROLE_LABELS[r.requestedBy.role as UserRole] ?? r.requestedBy.role;

  async function answer(approve: boolean) {
    setProblem(null);
    try {
      const answered = (await decide({ id: r.id, approve }).unwrap()).data;
      push("success", approve && r.newMarks ? `Accepted: the marks are now ${answered.newMarks?.to ?? r.newMarks.to}` : approve ? `Accepted: ${r.requestedBy.name} can change it once` : "Request declined");
    } catch (err) {
      setProblem(getApiError(err)?.message ?? "Could not answer the request. Please try again.");
    }
  }

  return (
    <li aria-label={r.title}>
      <Card className="space-y-2 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-foreground-muted">{KIND_WORD[r.kind]}</p>
            <p className="font-bold text-foreground">{r.title}</p>
            {r.detail && <p className="text-sm text-foreground-muted">{r.detail}</p>}
          </div>
          <Badge tone={look.tone}>{look.label}</Badge>
        </div>
        {r.newMarks && (
          <p aria-label={`From ${r.newMarks.from} to ${r.newMarks.to}`} className="flex flex-wrap items-center gap-2 text-base font-bold text-foreground">
            <span className="text-foreground-muted">{r.newMarks.from}</span>
            <ArrowRight className="size-4 text-foreground-muted" aria-hidden />
            <span className="text-primary-deep">{r.newMarks.to}</span>
          </p>
        )}
        <p className="rounded-lg bg-surface-muted px-3 py-2 text-sm text-foreground">
          <span className="font-semibold">Reason: </span>
          {r.reason}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-foreground-muted">
            {`${r.requestedBy.name} (${role}) · ${when(r.createdAt)}`}
            {r.decidedBy && r.decidedAt && ` · ${look.label} by ${r.decidedBy.name}, ${when(r.decidedAt)}`}
          </p>
          {r.status === "pending" && (
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={isLoading} aria-label={`Decline ${r.title}`} onClick={() => sure.ask({ say: `The request "${r.title}" will be declined.`, yes: "Yes, decline", danger: true }, () => answer(false))}>
                <X className="size-4" aria-hidden />
                Decline
              </Button>
              <Button size="sm" loading={isLoading} aria-label={`Accept ${r.title}`} onClick={() => sure.ask({ say: r.newMarks ? `${r.title}: ${r.newMarks.from} will become ${r.newMarks.to} at once.` : `${r.requestedBy.name} will be able to change "${r.title}" one time.`, yes: "Yes, accept" }, () => answer(true))}>
                <Check className="size-4" aria-hidden />
                Accept
              </Button>
            </div>
          )}
        </div>
        {problem && (
          <p role="alert" className="text-xs font-semibold text-danger">
            {problem}
          </p>
        )}
        {sure.dialog}
      </Card>
    </li>
  );
}
