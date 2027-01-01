import { MessageCircle } from "lucide-react";
import { useSetSchoolWhatsAppMutation } from "../../redux/api/tenantApi";
import type { WhatsAppAccess } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { Switch } from "../ui/Switch";
import { useToast } from "../ui/toast-context";
import { useAsk } from "../ui/useAsk";

/** The super admin's permission for one approved school to send WhatsApp messages to parents (docs/whatsapp.md). */
export function WhatsAppPermissionCard({ schoolId, access }: { schoolId: string; access: WhatsAppAccess }) {
  const [setAllowed, { isLoading, originalArgs }] = useSetSchoolWhatsAppMutation();
  const { push } = useToast();
  const sure = useAsk();

  async function change(allowed: boolean) {
    try {
      await setAllowed({ id: schoolId, allowed }).unwrap();
      push("success", allowed ? "WhatsApp messages turned on for this school." : "WhatsApp messages turned off for this school.");
    } catch (err) {
      push("error", getApiError(err)?.message ?? "Could not save. Please try again.");
    }
  }

  return (
    <section className="rounded-2xl border border-border bg-surface p-5 shadow-card">
      <div className="flex items-center gap-2.5">
        <MessageCircle className="size-5 text-primary" aria-hidden />
        <h2 className="text-section-heading">WhatsApp messages</h2>
      </div>
      <p className="mt-2 text-sm text-foreground-muted">Fee reminders, receipts and admission messages to parents, a thank-you for an inquiry, and the school's daily staff attendance report. Each message is charged to the platform's Meta account.</p>
      <Switch className="mt-4" checked={isLoading ? originalArgs?.allowed === true : access.allowed} busy={isLoading} onChange={(allowed) => sure.ask({ say: `WhatsApp messages will be turned ${allowed ? "on" : "off"} for this school.`, yes: allowed ? "Yes, turn on" : "Yes, turn off" }, () => change(allowed))}>
        Allow for this school
      </Switch>
      {access.allowed && !access.enabled && <p className="mt-2 text-sm text-foreground-muted">The school has switched it off in its Settings.</p>}
      {sure.dialog}
    </section>
  );
}
