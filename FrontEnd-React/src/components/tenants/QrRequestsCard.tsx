import { useState } from "react";
import { QrCode } from "lucide-react";
import { useDecideQrRequestMutation, useGetQrRequestsQuery } from "../../redux/api/tenantApi";
import { getApiError } from "../../utils/apiErrors";
import { formatDate } from "../../utils/helpers";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { useToast } from "../ui/toast-context";
import { useAsk } from "../ui/useAsk";

/** Schools asking for a new attendance QR: the old one works until it is approved here. Nothing shows when nobody is waiting. */
export function QrRequestsCard() {
  const { data } = useGetQrRequestsQuery();
  const [decide, { isLoading }] = useDecideQrRequestMutation();
  const [busy, setBusy] = useState("");
  const { push } = useToast();
  const sure = useAsk();
  const requests = data?.data ?? [];
  if (requests.length === 0) return null;

  async function answer(id: string, decision: "approve" | "reject") {
    setBusy(`${id}-${decision}`);
    try {
      await decide({ id, decision }).unwrap();
      push("success", decision === "approve" ? "New QR code made. The school has been told." : "Request refused. The school has been told.");
    } catch (error) {
      push("error", getApiError(error)?.message ?? "Try again.");
    }
  }

  return (
    <Card className="space-y-3 p-5">
      <h2 className="flex items-center gap-2 text-section-heading">
        <QrCode aria-hidden className="size-5 text-primary" />
        New attendance QR requests
      </h2>
      <ul className="divide-y divide-border">
        {requests.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="font-semibold text-foreground">{r.branchName ? `${r.schoolName} · ${r.branchName}` : r.schoolName}</p>
              <p className="text-xs text-foreground-muted">
                Asked on {formatDate(r.askedAt)}
                {r.askedBy ? ` by ${r.askedBy}` : ""}
              </p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={isLoading} loading={isLoading && busy === `${r.id}-reject`} onClick={() => sure.ask({ say: `The request of ${r.schoolName} will be refused.`, yes: "Yes, reject", danger: true }, () => answer(r.id, "reject"))}>
                Reject
              </Button>
              <Button size="sm" disabled={isLoading} loading={isLoading && busy === `${r.id}-approve`} onClick={() => sure.ask({ say: `${r.schoolName} gets a new QR code. The old one stops working.`, yes: "Yes, approve" }, () => answer(r.id, "approve"))}>
                Approve
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {sure.dialog}
    </Card>
  );
}
