import { useState } from "react";
import { Bell } from "lucide-react";
import { useSaveFeeReminderMutation } from "../../redux/api/feesApi";
import type { FeeReminder } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { fieldErrorsOf } from "../../utils/fees";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Switch } from "../ui/Switch";
import { useToast } from "../ui/toast-context";

const BAD_DAYS = "Enter 1 to 30 days";

/** One part of the reminder: on or off, and its days. */
function Part({ title, daysLabel, after, on, setOn, days, setDays, error }: { title: string; daysLabel: string; after: string; on: boolean; setOn: (on: boolean) => void; days: string; setDays: (days: string) => void; error?: string }) {
  return (
    <div className="space-y-2 rounded-xl border border-border p-3">
      <Switch checked={on} onChange={setOn}>
        {title}
      </Switch>
      {on && (
        <div className="flex items-center gap-2 text-sm text-foreground-muted">
          <Input type="number" inputMode="numeric" min={1} max={30} className="w-24" aria-label={daysLabel} value={days} aria-invalid={!!error} onChange={(e) => setDays(e.target.value)} />
          <span>{after}</span>
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** When parents are reminded of a fee's due date: one choice for the whole school. Paying later costs nothing extra. */
export function ReminderDialog({ reminder, onClose }: { reminder: FeeReminder; onClose: () => void }) {
  const [beforeOn, setBeforeOn] = useState(reminder.beforeDays !== null);
  const [before, setBefore] = useState(String(reminder.beforeDays ?? 5));
  const [afterOn, setAfterOn] = useState(reminder.everyDays !== null);
  const [every, setEvery] = useState(String(reminder.everyDays ?? 7));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [save, saving] = useSaveFeeReminderMutation();
  const { push } = useToast();

  async function submit() {
    setProblem(null);
    const days = (text: string) => (/^\d+$/.test(text.trim()) && Number(text) >= 1 && Number(text) <= 30 ? Number(text) : null);
    const local: Record<string, string> = {};
    if (beforeOn && days(before) === null) local.beforeDays = BAD_DAYS;
    if (afterOn && days(every) === null) local.everyDays = BAD_DAYS;
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    try {
      await save({ beforeDays: beforeOn ? days(before) : null, everyDays: afterOn ? days(every) : null }).unwrap();
      push("success", "Reminder saved");
      onClose();
    } catch (err) {
      const server = fieldErrorsOf(err, getApiError);
      setErrors(server);
      setProblem(Object.keys(server).length > 0 ? null : (getApiError(err)?.message ?? "Could not save. Please try again."));
    }
  }

  return (
    <AppModal
      title="Fee reminder"
      icon={Bell}
      busy={saving.isLoading}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving.isLoading}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={saving.isLoading}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Part title="Remind before the due date" daysLabel="Days before the due date" after="days before" on={beforeOn} setOn={setBeforeOn} days={before} setDays={setBefore} error={errors.beforeDays} />
        <Part title="Remind after the due date until paid" daysLabel="Days between reminders after the due date" after="days apart" on={afterOn} setOn={setAfterOn} days={every} setDays={setEvery} error={errors.everyDays} />
        <p className="rounded-xl bg-primary-soft px-3 py-2 text-sm font-medium text-primary-deep">Sent each morning in the app to parents who can sign in. No late fine is charged.</p>
      </div>
      <ModalError message={problem} />
    </AppModal>
  );
}
