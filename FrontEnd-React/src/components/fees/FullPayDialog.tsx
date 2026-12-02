import { useState } from "react";
import { BadgePercent } from "lucide-react";
import { useSaveFullPayMutation } from "../../redux/api/feesApi";
import type { ClassFees, FeeStructure } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { fieldErrorsOf, rupees } from "../../utils/fees";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { DateBox } from "../ui/DateBox";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { useToast } from "../ui/toast-context";
import { CheckList } from "./FeeBits";

/** The last day of the month a session starts in: "2026-04-30" for one that starts on 1 April 2026. */
const endOfFirstMonth = (startDate: string) => {
  const [year, month] = startDate.split("-").map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
};

/**
 * The discount for a family that pays the yearly fee at once: a percentage off the yearly fees ticked (all of them to start with), if paid by
 * the last day. The window shows what the yearly fee would become.
 */
export function FullPayDialog({ klass, year, onClose }: { klass: ClassFees; year: NonNullable<FeeStructure["year"]>; onClose: () => void }) {
  const yearly = klass.items.filter((i) => i.group === "yearly");
  const [percentText, setPercentText] = useState(klass.fullPay ? String(klass.fullPay.percent) : "");
  const [lastDay, setLastDay] = useState(klass.fullPay?.lastDay ?? endOfFirstMonth(year.startDate));
  // No fees named = every yearly fee.
  const [itemIds, setItemIds] = useState<string[]>(klass.fullPay?.itemIds.length ? klass.fullPay.itemIds : yearly.map((i) => i.id));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [save, saving] = useSaveFullPayMutation();
  const { push } = useToast();
  const percent = Number(percentText);
  // The server's sum: a whole rupee off the fees ticked, for a new student and for an old one.
  const offOf = (pick: (i: (typeof yearly)[number]) => number) => Math.round((yearly.filter((i) => itemIds.includes(i.id)).reduce((sum, i) => sum + pick(i), 0) * percent) / 100);
  const off = offOf((i) => i.amount);
  const oldOff = offOf((i) => i.oldAmount);
  const totals = klass.totals;
  const differ = totals.yearly !== totals.oldYearly;
  const becomes = (who: string, from: number, less: number) => `${who}: ${rupees(from)} becomes ${rupees(from - less)}`;

  async function submit() {
    setProblem(null);
    const local: Record<string, string> = {};
    if (!(percent > 0)) local.percent = "Enter a percentage above 0";
    else if (percent > 100) local.percent = "A percentage cannot be more than 100";
    else if (Math.abs(percent * 100 - Math.round(percent * 100)) > 1e-6) local.percent = "Use at most two decimals";
    if (!lastDay) local.lastDay = "Choose the last day";
    else if (lastDay < year.startDate || lastDay > year.endDate) local.lastDay = `Choose a day in ${year.name}`;
    if (itemIds.length === 0) local.itemIds = "Choose the fees it takes off";
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    // Every fee ticked is kept as "every yearly fee", so one added later is discounted too.
    const all = yearly.every((i) => itemIds.includes(i.id));
    try {
      await save({ classId: klass.id, body: { percent, lastDay, itemIds: all ? [] : itemIds } }).unwrap();
      push("success", "Discount saved");
      onClose();
    } catch (err) {
      const server = fieldErrorsOf(err, getApiError);
      setErrors(server);
      setProblem(Object.keys(server).length > 0 ? null : (getApiError(err)?.message ?? "Could not save. Please try again."));
    }
  }

  return (
    <AppModal
      title={`Discount for paying at once (${klass.name})`}
      icon={BadgePercent}
      size="lg"
      busy={saving.isLoading}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving.isLoading}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={saving.isLoading}>
            Save discount
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="discount-percent" label="Percentage off" error={errors.percent}>
            <Input id="discount-percent" type="number" inputMode="decimal" min={0} max={100} prefix="%" value={percentText} placeholder="5" aria-invalid={!!errors.percent} onChange={(e) => setPercentText(e.target.value)} />
          </Field>
          <Field id="discount-day" label="Last day" error={errors.lastDay}>
            <DateBox id="discount-day" label="Last day" value={lastDay} onChange={setLastDay} min={year.startDate} max={year.endDate} invalid={!!errors.lastDay} />
          </Field>
        </div>
        <Field id="discount-fees" label="Fees it takes off" error={errors.itemIds}>
          <CheckList items={yearly} picked={itemIds} onChange={setItemIds} label="Fees it takes off" />
        </Field>
        {(off > 0 || oldOff > 0) && percent <= 100 && (
          <div aria-live="polite" className="rounded-xl bg-primary-soft px-3 py-2 text-sm font-semibold text-primary-deep">
            {differ ? (
              <>
                {totals.yearly > 0 && <p>{becomes("New student", totals.yearly, off)}</p>}
                {totals.oldYearly > 0 && <p>{becomes("Old student", totals.oldYearly, oldOff)}</p>}
              </>
            ) : (
              <p>{`A yearly fee of ${rupees(totals.yearly)} becomes ${rupees(totals.yearly - off)}`}</p>
            )}
          </div>
        )}
      </div>
      <ModalError message={problem} />
    </AppModal>
  );
}
