import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { useGetWhatsAppQuery, useSetStaffReportMutation, useSetWhatsAppEnabledMutation } from "../../redux/api/whatsappApi";
import type { WhatsAppSettings } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { Switch } from "../ui/Switch";
import { TimeBox } from "../ui/TimeBox";
import { useGuardedSave } from "../../hooks/useGuardedSave";
import { useShowProblem } from "../../hooks/useShowProblem";
import { useToast } from "../ui/toast-context";
import { LeaveGuard } from "../ui/LeaveGuard";

const MOBILE = /^[6-9]\d{9}$/;

/** The daily staff attendance report: the number it goes to (empty: no report) and its time. */
function StaffReportForm({ saved }: { saved: WhatsAppSettings["staffReport"] }) {
  const stored = { mobile: saved.mobile ?? "", time: saved.time };
  // What was typed; null while nothing was, so a fresh answer of the server shows through.
  const [typed, setTyped] = useState<typeof stored | null>(null);
  const draft = typed ?? stored;
  const changed = draft.mobile !== stored.mobile || draft.time !== stored.time;
  const { guard, message } = useGuardedSave(draft.time ? null : "Choose the time to send the report", "staff-report-problem");
  const show = useShowProblem();
  const [save, { isLoading }] = useSetStaffReportMutation();
  const [error, setError] = useState<string | null>(null);
  const { push } = useToast();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (isLoading) return;
    if (draft.mobile && !MOBILE.test(draft.mobile)) {
      setError("Enter a 10-digit mobile number");
      show("staff-report-mobile");
      return;
    }
    setError(null);
    try {
      await save(draft).unwrap();
      setTyped(null);
      push("success", draft.mobile ? "Staff attendance report saved." : "Staff attendance report turned off.");
    } catch (err) {
      const apiError = getApiError(err);
      const details = Array.isArray(apiError?.details) ? (apiError.details as { message?: string }[]) : [];
      setError(details[0]?.message ?? apiError?.message ?? "Could not save. Please try again.");
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        guard(() => void submit(e))();
      }}
      noValidate
      className="space-y-3 border-t border-border pt-4"
    >
      <LeaveGuard when={changed} params={["tab", "edit"]} />
      <div>
        <h3 className="text-sm font-semibold text-foreground">Daily staff attendance report</h3>
        <p className="text-xs text-foreground-muted">Who came, who is absent and who has not marked yet. Once on each school day, not on holidays.</p>
      </div>
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <Field id="staff-report-mobile" label="WhatsApp number" optional hint="Leave empty to stop the report." error={error ?? undefined}>
          <Input
            id="staff-report-mobile"
            inputMode="numeric"
            autoComplete="off"
            placeholder="10-digit mobile number"
            maxLength={10}
            value={draft.mobile}
            aria-invalid={error ? true : undefined}
            onChange={(e) => setTyped({ ...draft, mobile: e.target.value.replace(/\D/g, "") })}
          />
        </Field>
        <Field id="staff-report-time" label="Send at" hint="From 7:00 AM to 9:00 PM.">
          <TimeBox id="staff-report-time" label="Send at" value={draft.time} onChange={(time) => setTyped({ ...draft, time })} />
        </Field>
      </div>
      {message}
      <div className="flex justify-end">
        <Button type="submit" loading={isLoading} disabled={!changed}>
          Save report
        </Button>
      </div>
    </form>
  );
}

/**
 * Settings > School details: the school's own switch for WhatsApp messages to parents. Only there once EduCentrex (the super admin) has given
 * the school the feature; until then nothing is shown.
 */
export function WhatsAppSettingCard() {
  const { data } = useGetWhatsAppQuery();
  const [setEnabled, { isLoading, originalArgs }] = useSetWhatsAppEnabledMutation();
  const { push } = useToast();
  const access = data?.data;
  if (!access?.allowed) return null;

  async function change(next: boolean) {
    try {
      await setEnabled(next).unwrap();
      push("success", next ? "WhatsApp messages are on." : "WhatsApp messages are off.");
    } catch (err) {
      push("error", getApiError(err)?.message ?? "Could not save. Please try again.");
    }
  }

  return (
    <Card className="space-y-3 p-5 sm:p-6">
      <div className="flex items-center gap-2.5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <MessageCircle className="size-5" aria-hidden />
        </span>
        <h2 className="text-section-heading">WhatsApp messages</h2>
      </div>
      <Switch
        checked={isLoading ? originalArgs === true : access.enabled}
        busy={isLoading}
        onChange={change}
        hint="Fee reminders, fee receipts and admission confirmations go to the primary guardian's mobile. An inquiry is thanked only with its WhatsApp button."
      >
        Send WhatsApp messages to parents
      </Switch>
      <p className="text-xs text-foreground-muted">Keep this on only if your parents have agreed to get WhatsApp messages from the school.</p>
      {access.enabled && <StaffReportForm saved={access.staffReport} />}
    </Card>
  );
}
