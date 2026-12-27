import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { FeatureGate } from "../../features/FeatureGate";
import { useThankOnWhatsAppMutation } from "../../redux/api/inquiriesApi";
import { ConfirmWhatsApp } from "../accounts/ConfirmWhatsApp";
import { Button } from "../ui/Button";
import { useToast } from "../ui/toast-context";

/** Whom the thank-you goes to: the parent of a family's inquiry, or (`person`) a teacher, staff member or anyone else who came. */
export interface Thanked {
  id: string;
  name: string;
  mobile: string;
  person?: boolean;
}

/** Asks once more, then the thank-you goes at once (docs/whatsapp.md). */
export function ConfirmThanks({ to, onClose }: { to: Thanked; onClose: () => void }) {
  const [thank] = useThankOnWhatsAppMutation();
  const { push } = useToast();

  async function send() {
    const { mobile } = (await thank({ id: to.id, person: to.person }).unwrap()).data;
    push("success", `Thank-you sent on WhatsApp to ${mobile}`);
  }

  return <ConfirmWhatsApp what="A thank-you with the inquiry's details" to={to.name} mobile={to.mobile} onSend={send} onClose={onClose} />;
}

/** The button of an inquiry. `small`: the icon alone, for a list. */
export function ThankButton({ to, small = false }: { to: Thanked; small?: boolean }) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <FeatureGate feature="whatsapp">
        <Button
          variant="outline"
          size={small ? "sm" : "md"}
          className={small ? "px-2.5" : undefined}
          title="Send a thank-you on WhatsApp"
          aria-label={small ? `Send a thank-you to ${to.name} on WhatsApp` : undefined}
          onClick={() => setAsking(true)}
        >
          <MessageCircle className="size-4 text-success" aria-hidden />
          {!small && "Send on WhatsApp"}
        </Button>
      </FeatureGate>
      {asking && <ConfirmThanks to={to} onClose={() => setAsking(false)} />}
    </>
  );
}

/** Beside Save in a new inquiry's window: saves it, then asks about the thank-you. */
export function SaveAndSend({ onClick, loading, disabled }: { onClick: () => void; loading: boolean; disabled: boolean }) {
  return (
    // On a phone three buttons do not fit side by side: this one takes the line above the other two.
    <FeatureGate feature="whatsapp" className="max-sm:order-first max-sm:w-full">
      <Button variant="outline" onClick={onClick} loading={loading} disabled={disabled} className="whitespace-nowrap max-sm:order-first max-sm:w-full">
        <MessageCircle className="size-4 text-success" aria-hidden />
        Save & send on WhatsApp
      </Button>
    </FeatureGate>
  );
}
