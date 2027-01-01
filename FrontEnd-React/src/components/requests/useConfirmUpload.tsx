import { useState, type ReactNode } from "react";
import { ShieldAlert } from "lucide-react";
import { useAppSelector } from "../../redux/hooks";
import { decidesRequests, GRACE_MINUTES } from "../../utils/changeRequests";
import { AskDialog } from "../students/form/AskDialog";

/**
 * "Are you sure?" before giving something that is then locked (docs/requests.md, the owner: "upload kro to pucho are u sure"): once given, it is
 * its giver's to change for 15 minutes, then neither changed nor deleted without the school admin's permission (the owner: say so before it is
 * uploaded). The admin, who is never locked, is not asked.
 * `ask(what, go, saving, atOnce)`: runs `go` at once for the admin, else after Yes; `saving` for marks and targets (saved, not uploaded); `atOnce`: there are no
 * 15 minutes (the marks of a class that is published).
 */
export function useConfirmUpload(): { ask: (what: string, go: () => void, saving?: boolean, atOnce?: boolean) => void; dialog: ReactNode } {
  const decides = decidesRequests(useAppSelector((state) => state.auth.user));
  const [pending, setPending] = useState<{ what: string; go: () => void; saving: boolean; atOnce: boolean } | null>(null);
  const ask = (what: string, go: () => void, saving = false, atOnce = false) => (decides ? go() : setPending({ what, go, saving, atOnce }));
  const dialog = pending && (
    <AskDialog title="Are you sure?" icon={ShieldAlert} confirmLabel={pending.saving ? "Yes, save" : "Yes, upload"} onClose={() => setPending(null)} onConfirm={pending.go}>
      {pending.atOnce ? (
        <p>
          Check that <span className="font-semibold text-foreground">{pending.what}</span> are right before you save. This class is published, so once saved they cannot be
          changed without the school admin&apos;s permission.
        </p>
      ) : pending.saving ? (
        <p>
          Check that <span className="font-semibold text-foreground">{pending.what}</span> are right before you save. You can change them for{" "}
          <span className="font-semibold text-foreground">{GRACE_MINUTES} minutes</span> after they are first saved. After that they cannot be changed without the
          school admin&apos;s permission.
        </p>
      ) : (
        <p>
          Check that <span className="font-semibold text-foreground">{pending.what}</span> is right before you upload it. You can change or remove it for{" "}
          <span className="font-semibold text-foreground">{GRACE_MINUTES} minutes</span> after uploading. After that it cannot be changed or deleted without
          the school admin&apos;s permission.
        </p>
      )}
    </AskDialog>
  );
  return { ask, dialog };
}
