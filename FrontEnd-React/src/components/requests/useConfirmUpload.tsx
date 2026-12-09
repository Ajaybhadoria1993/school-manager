import { useState, type ReactNode } from "react";
import { ShieldAlert } from "lucide-react";
import { useAppSelector } from "../../redux/hooks";
import { decidesRequests } from "../../utils/changeRequests";
import { AskDialog } from "../students/form/AskDialog";

/**
 * "Are you sure?" before giving something that is then locked (docs/requests.md, the owner: "upload kro to pucho are u sure"): once given, it is
 * neither changed nor deleted without the school admin's permission. The admin, who is never locked, is not asked.
 * `ask(what, go, saving)`: runs `go` at once for the admin, else after Yes; `saving` for marks (saved, not uploaded).
 */
export function useConfirmUpload(): { ask: (what: string, go: () => void, saving?: boolean) => void; dialog: ReactNode } {
  const decides = decidesRequests(useAppSelector((state) => state.auth.user));
  const [pending, setPending] = useState<{ what: string; go: () => void; saving: boolean } | null>(null);
  const ask = (what: string, go: () => void, saving = false) => (decides ? go() : setPending({ what, go, saving }));
  const dialog = pending && (
    <AskDialog title="Are you sure?" icon={ShieldAlert} confirmLabel={pending.saving ? "Yes, save" : "Yes, upload"} onClose={() => setPending(null)} onConfirm={pending.go}>
      <p>
        Check that <span className="font-semibold text-foreground">{pending.what}</span> {pending.saving ? "are" : "is"} right. Once {pending.saving ? "saved" : "uploaded"}, {pending.saving ? "they" : "it"}{" "}
        cannot be changed or deleted without the school admin&apos;s permission.
      </p>
    </AskDialog>
  );
  return { ask, dialog };
}
