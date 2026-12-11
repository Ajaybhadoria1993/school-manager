import { atMostTwoDecimals } from "../../utils/money";
import { useState } from "react";
import { AlarmClock } from "lucide-react";
import { useSaveLateFineMutation } from "../../redux/api/feesApi";
import type { LateFine } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { fieldErrorsOf, fitsRupees, rupees } from "../../utils/fees";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { ChipPicker } from "../ui/ChipPicker";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { Switch } from "../ui/Switch";
import { useToast } from "../ui/toast-context";

const PER: readonly { value: LateFine["per"]; label: string }[] = [
  { value: "day", label: "Each day" },
  { value: "month", label: "Each month" },
  { value: "year", label: "Each year" },
];
const UNIT: Record<LateFine["per"], string> = { day: "day", month: "month", year: "year" };

/** An amount typed, or the problem with it. */
const money = (text: string, required: boolean): { value: number | null; problem?: string } => {
  const t = text.trim();
  if (!t) return required ? { value: null, problem: "Enter the amount" } : { value: null };
  const n = Number(t);
  if (!Number.isFinite(n) || n <= 0 || !fitsRupees(t)) return { value: null, problem: "Enter an amount above 0" };
  if (!atMostTwoDecimals(n)) return { value: null, problem: "Use at most two decimals (paise)" };
  return { value: n };
};

/**
 * The late fine, for the whole school (2026-12-07, owner: optional; by the day, the month or the year). Off by default. On: so much for each
 * day, month or year a fee is late, after some days of grace, never more than the most for one fee.
 */
export function LateFineDialog({ lateFine, onClose }: { lateFine: LateFine | null; onClose: () => void }) {
  const [on, setOn] = useState(lateFine !== null);
  const [per, setPer] = useState<LateFine["per"]>(lateFine?.per ?? "day");
  const [amount, setAmount] = useState(lateFine ? String(lateFine.amount) : "");
  const [grace, setGrace] = useState(String(lateFine?.graceDays ?? 0));
  const [max, setMax] = useState(lateFine?.max != null ? String(lateFine.max) : "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [save, saving] = useSaveLateFineMutation();
  const { push } = useToast();

  async function submit() {
    setProblem(null);
    const local: Record<string, string> = {};
    const a = money(amount, true);
    const m = money(max, false);
    const g = grace.trim() === "" ? 0 : Number(grace);
    if (on) {
      if (a.problem) local["lateFine.amount"] = a.problem;
      if (m.problem) local["lateFine.max"] = m.problem;
      if (!Number.isInteger(g) || g < 0 || g > 365) local["lateFine.graceDays"] = "Enter 0 to 365 days";
    }
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    try {
      await save({ lateFine: on ? { per, amount: a.value!, graceDays: g, max: m.value } : null }).unwrap();
      push("success", "Late fine saved");
      onClose();
    } catch (err) {
      const server = fieldErrorsOf(err, getApiError);
      setErrors(server);
      setProblem(Object.keys(server).length > 0 ? null : (getApiError(err)?.message ?? "Could not save. Please try again."));
    }
  }

  const a = money(amount, true).value;
  const g = Number(grace) || 0;
  return (
    <AppModal
      title="Late fine"
      icon={AlarmClock}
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
      <div className="space-y-4">
        <Switch checked={on} onChange={setOn}>
          Charge a late fine
        </Switch>
        {on && (
          <>
            <ChipPicker label="Counted" options={PER} value={per} onChange={(v) => setPer(v as LateFine["per"])} />
            <div className="grid gap-3 sm:grid-cols-3">
              <Field id="fine-amount" label={`Fine for each ${UNIT[per]}`} error={errors["lateFine.amount"]}>
                <Input id="fine-amount" type="number" inputMode="decimal" min={0} prefix="₹" value={amount} aria-invalid={!!errors["lateFine.amount"]} onChange={(e) => setAmount(e.target.value)} />
              </Field>
              <Field id="fine-grace" label="Days of grace" error={errors["lateFine.graceDays"]}>
                <Input id="fine-grace" type="number" inputMode="numeric" min={0} max={365} value={grace} aria-invalid={!!errors["lateFine.graceDays"]} onChange={(e) => setGrace(e.target.value)} />
              </Field>
              <Field id="fine-max" label="Most for one fee" optional error={errors["lateFine.max"]}>
                <Input id="fine-max" type="number" inputMode="decimal" min={0} prefix="₹" value={max} aria-invalid={!!errors["lateFine.max"]} onChange={(e) => setMax(e.target.value)} />
              </Field>
            </div>
            {a !== null && (
              <p className="rounded-xl bg-primary-soft px-3 py-2 text-sm font-medium text-primary-deep">
                {`${rupees(a)} for each ${UNIT[per]} late, from ${g + 1} ${g + 1 === 1 ? "day" : "days"} after the due date${max.trim() ? `, up to ${rupees(Number(max))} on one fee` : ""}.`}
              </p>
            )}
          </>
        )}
      </div>
      <ModalError message={problem} />
    </AppModal>
  );
}
