import { useState } from "react";
import { Link } from "react-router";
import { ArrowRight, Check, X } from "lucide-react";
import { useApproveRoleChangeMutation, useGetRoleChangesQuery, useRejectRoleChangeMutation } from "../../redux/api/roleChangeApi";
import { ConfirmModal } from "../../components/classes/ConfirmModal";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Textarea } from "../../components/ui/Input";
import { PageTabs } from "../../components/ui/PageTabs";
import { Skeleton } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/toast-context";
import type { PlatformRoleChange } from "../../types";
import { formatDay } from "../../utils/academicYear";
import { getApiError } from "../../utils/apiErrors";

const TONE = { pending: "warning", approved: "success", rejected: "neutral", cancelled: "neutral" } as const;
const WORD = { pending: "Waiting", approved: "Approved", rejected: "Rejected", cancelled: "Cancelled" } as const;

/** Super admin > Role changes (`/super-admin/role-changes`): every school admin's request to change their own role, to approve or reject. */
export default function RoleChangesPage() {
  const [status, setStatus] = useState<"pending" | "all">("pending");
  const res = useGetRoleChangesQuery(status);
  const [approve] = useApproveRoleChangeMutation();
  const [reject] = useRejectRoleChangeMutation();
  const { push } = useToast();
  const [approving, setApproving] = useState<PlatformRoleChange | null>(null);
  const [rejecting, setRejecting] = useState<PlatformRoleChange | null>(null);
  const [reason, setReason] = useState("");
  const items = res.data?.data.items ?? [];

  return (
    <div className="space-y-6">
      <StudentFormHeader title="Role changes" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
      <PageTabs
        label="Which requests to show"
        tabs={[
          { id: "pending", label: "Waiting" },
          { id: "all", label: "All" },
        ]}
        value={status}
        onChange={setStatus}
      />
      {res.isLoading ? (
        <Skeleton className="h-48 rounded-2xl" />
      ) : res.error && !res.data ? (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the requests."}</p>
          <Button variant="outline" onClick={() => res.refetch()}>
            Try again
          </Button>
        </Card>
      ) : items.length === 0 ? (
        <p className="rounded-2xl border border-border bg-surface px-4 py-10 text-center text-sm text-foreground-muted">
          {status === "pending" ? "No requests are waiting." : "No requests yet."}
        </p>
      ) : (
        <ul className="space-y-3">
          {items.map((r) => (
            <li key={r.id}>
              <Card className="flex flex-wrap items-start justify-between gap-4 p-4">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={`/super-admin/schools/${r.schoolId}`} className="font-bold text-foreground hover:text-primary-deep">
                      {r.school}
                    </Link>
                    <Badge tone={TONE[r.status]}>{WORD[r.status]}</Badge>
                  </div>
                  <p className="text-sm text-foreground-muted">
                    <span>{r.admin}</span>
                    {r.email ? ` · ${r.email}` : ""} · {formatDay(r.createdAt.slice(0, 10))}
                  </p>
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                    <span>{r.from || "-"}</span>
                    <ArrowRight className="size-4 text-foreground-muted" aria-label="to" />
                    <span>{r.to}</span>
                  </p>
                  <p className="break-words text-sm text-foreground">{r.reason}</p>
                  {r.note && <p className="text-xs text-foreground-muted">Rejected because: {r.note}</p>}
                </div>
                {r.status === "pending" && (
                  <div className="flex gap-2">
                    <Button size="sm" aria-label={`Approve ${r.school}`} onClick={() => setApproving(r)}>
                      <Check className="size-4" aria-hidden />
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={`Reject ${r.school}`}
                      onClick={() => {
                        setReason("");
                        setRejecting(r);
                      }}
                    >
                      <X className="size-4" aria-hidden />
                      Reject
                    </Button>
                  </div>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}

      {approving && (
        <ConfirmModal
          title="Approve this role change?"
          confirmLabel="Approve"
          icon={Check}
          tone="primary"
          onClose={() => setApproving(null)}
          onConfirm={async () => {
            await approve(approving.id).unwrap();
            push("success", `${approving.admin} is now the ${approving.to}`);
          }}
        >
          <p>
            {approving.admin} of {approving.school} becomes the {approving.to}.
          </p>
        </ConfirmModal>
      )}
      {rejecting && (
        <ConfirmModal
          title="Reject this role change?"
          confirmLabel="Reject"
          icon={X}
          problem={reason.trim().length < 3 ? "Write the reason (at least 3 letters)" : null}
          onClose={() => setRejecting(null)}
          onConfirm={async () => {
            await reject({ id: rejecting.id, reason: reason.trim() }).unwrap();
            push("success", "The request is rejected");
          }}
        >
          <label className="block space-y-1.5 text-sm font-semibold text-foreground">
            Reason
            <Textarea rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
        </ConfirmModal>
      )}
    </div>
  );
}
