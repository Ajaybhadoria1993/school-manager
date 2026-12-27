import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { FeatureGate } from "../../features/FeatureGate";
import { useRemindOnWhatsAppMutation } from "../../redux/api/feesApi";
import { ConfirmWhatsApp } from "../accounts/ConfirmWhatsApp";
import { Button } from "../ui/Button";
import { useToast } from "../ui/toast-context";

/**
 * Asks the parent for the fee due on WhatsApp: asked once more, then the school's own message goes at once (docs/whatsapp.md). `small`: the icon
 * alone, for a list.
 */
export function RemindButton({ studentId, name, mobile, small = false }: { studentId: string; name: string; mobile: string; small?: boolean }) {
  const [remind] = useRemindOnWhatsAppMutation();
  const [asking, setAsking] = useState(false);
  const { push } = useToast();

  async function send() {
    const { mobile: to } = (await remind(studentId).unwrap()).data;
    push("success", `Fee reminder for ${name} sent on WhatsApp to ${to}`);
  }

  return (
    <>
      <FeatureGate feature="whatsapp">
        <Button
          variant="outline"
          size={small ? "sm" : "md"}
          className={small ? "px-2.5" : undefined}
          title="Send a fee reminder on WhatsApp"
          aria-label={small ? `Remind ${name}'s parent on WhatsApp` : "Remind on WhatsApp"}
          onClick={() => setAsking(true)}
        >
          <MessageCircle className="size-4 text-success" aria-hidden />
          {!small && "WhatsApp"}
        </Button>
      </FeatureGate>
      {asking && <ConfirmWhatsApp what={`A fee reminder for ${name}`} mobile={mobile} onSend={send} onClose={() => setAsking(false)} />}
    </>
  );
}
