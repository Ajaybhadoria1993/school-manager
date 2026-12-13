import { useState } from "react";
import { Check, X } from "lucide-react";
import { ROLE_LABELS } from "../../components/layout/nav-config";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { PageTabs } from "../../components/ui/PageTabs";
import { Skeleton } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/toast-context";
import { useAuth } from "../../hooks/useAuth";
import { useDecideRequestMutation, useGetRequestsQuery } from "../../redux/api/requestsApi";
import type { ChangeKind, ChangeRequest, RequestStatus, UserRole } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { decidesRequests } from "../../utils/changeRequests";

const KIND_WORD: Record<ChangeKind, string> = {
  student_document: "Student document",
  person_document: "Staff document",
  person_resume: "Resume",
  inquiry_resume: "Inquiry resume",
  diary_photo: "CW/HW photo",
  marks: "Marks",
  subject_target: "Targets",
  exam_chapters: "Exam chapters",
};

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
 * once and asks to change, with their reason, who they are and what it is about, the newest on top. **Accept** allows that one change once;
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
  const look = STATUS_LOOK[r.status];
  const role = ROLE_LABELS[r.requestedBy.role as UserRole] ?? r.requestedBy.role;

  async function answer(approve: boolean) {
    setProblem(null);
    try {
      await decide({ id: r.id, approve }).unwrap();
      push("success", approve ? `Accepted: ${r.requestedBy.name} can change it once` : "Request declined");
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
              <Button size="sm" variant="outline" disabled={isLoading} aria-label={`Decline ${r.title}`} onClick={() => void answer(false)}>
                <X className="size-4" aria-hidden />
                Decline
              </Button>
              <Button size="sm" loading={isLoading} aria-label={`Accept ${r.title}`} onClick={() => void answer(true)}>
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
      </Card>
    </li>
  );
}
