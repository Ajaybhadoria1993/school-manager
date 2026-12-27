import { MessageCircle } from "lucide-react";
import { ConfirmModal } from "../classes/ConfirmModal";

/** Asks before a WhatsApp message goes: it reaches the parent at once and cannot be taken back. If it does not go, the reason is shown here. */
export function ConfirmWhatsApp({ what, mobile, onSend, onClose }: { what: string; mobile: string; onSend: () => Promise<unknown>; onClose: () => void }) {
  return (
    <ConfirmModal title="Send on WhatsApp?" confirmLabel="Send" tone="primary" icon={MessageCircle} onConfirm={onSend} onClose={onClose}>
      <p>
        {what} will be sent to the parent on WhatsApp: <span className="font-semibold text-foreground">{mobile}</span>
      </p>
      <p>It goes at once and cannot be taken back.</p>
    </ConfirmModal>
  );
}
