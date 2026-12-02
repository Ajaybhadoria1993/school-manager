import { useState } from "react";
import { IndianRupee } from "lucide-react";
import { FEE_NAMES } from "../../constants/fees";
import { useAddFeeItemMutation, useUpdateFeeItemMutation } from "../../redux/api/feesApi";
import type { FeeGroup, FeeItem, FeeSection, FeeStructure, StudentType } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { amountFor, fieldErrorsOf, otherType, rupees } from "../../utils/fees";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { DateBox } from "../ui/DateBox";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { Switch } from "../ui/Switch";
import { useToast } from "../ui/toast-context";
import { WhichStudents } from "./FeeBits";

/** What is wrong with an amount as typed (an empty box is not wrong by itself). */
const amountProblem = (text: string) => {
  if (!text.trim()) return null;
  const n = Number(text);
  if (!(n >= 0)) return "Enter an amount above 0";
  return Math.abs(n * 100 - Math.round(n * 100)) > 1e-6 ? "Use at most two decimals (paise)" : null;
};

/**
 * Add a fee to a section of a class (with the section's own Add), or change one, on the New student or Old student tab: a name and an amount
 * (for the whole year, in a yearly section), for both kinds of student or only the tab's. Both to start with; the tab's only for an admission
 * fee being added and for a fee whose two amounts already differ. A separate fee also has its due date and may be only for the students who
 * want it; an admission fee may be returned.
 */
export function FeeItemDialog({
  classId,
  className,
  who,
  section,
  year,
  item,
  onClose,
}: {
  classId: string;
  className: string;
  /** The tab it was opened from. */
  who: StudentType;
  /** The section a new fee goes in (not given when one is changed: it stays where it is). */
  section?: FeeSection;
  year: NonNullable<FeeStructure["year"]>;
  item?: FeeItem;
  onClose: () => void;
}) {
  const sectionId = item?.sectionId ?? section?.id;
  // How a fee is paid follows its section (a fee that is changed keeps its own kind).
  const group: FeeGroup = item?.group ?? (section?.kind as FeeGroup | undefined) ?? "yearly";
  const [name, setName] = useState(item?.name ?? "");
  const other = otherType(who);
  const own = item ? amountFor(item, who) : 0;
  const theirs = item ? amountFor(item, other) : 0;
  const [amountText, setAmountText] = useState(own > 0 ? String(own) : "");
  const [both, setBoth] = useState(() => (item ? item.amount === item.oldAmount : group !== "admission"));
  const [dueDate, setDueDate] = useState(item?.dueDate ?? "");
  const [optional, setOptional] = useState(item?.optional ?? false);
  const [refundable, setRefundable] = useState(item?.refundable ?? false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [add, adding] = useAddFeeItemMutation();
  const [update, updating] = useUpdateFeeItemMutation();
  const { push } = useToast();
  const busy = adding.isLoading || updating.isLoading;
  const separate = group === "separate";

  async function save() {
    setProblem(null);
    const typed = Number(amountText) || 0;
    const rest = both ? typed : theirs;
    const amount = who === "new" ? typed : rest;
    const oldAmount = who === "old" ? typed : rest;
    const local: Record<string, string> = {};
    if (!name.trim()) local.name = "Enter the name of the fee";
    const wrong = amountProblem(amountText) ?? (amount > 0 || oldAmount > 0 ? null : "Enter an amount above 0");
    if (wrong) local.amount = wrong;
    if (separate && !dueDate) local.dueDate = "Choose the due date";
    else if (separate && (dueDate < year.startDate || dueDate > year.endDate)) local.dueDate = `Choose a day in ${year.name}`;
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    const body = { name: name.trim(), group, amount, oldAmount, dueDate: separate ? dueDate : null, optional: separate && optional, refundable: group === "admission" && refundable, sectionId };
    try {
      if (item) await update({ classId, itemId: item.id, body }).unwrap();
      else await add({ classId, body }).unwrap();
      push("success", item ? "Fee saved" : "Fee added");
      onClose();
    } catch (err) {
      const server = fieldErrorsOf(err, getApiError);
      setErrors(server);
      // A word about the section has no box of its own here (it was removed meanwhile), so it is said under the form.
      setProblem(server.sectionId ?? (Object.keys(server).length > 0 ? null : (getApiError(err)?.message ?? "Could not save. Please try again.")));
    }
  }

  return (
    <AppModal
      title={item ? `Change ${item.name} (${className})` : `Add to ${section?.name} (${className})`}
      icon={IndianRupee}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void save()} loading={busy}>
            {item ? "Save" : "Add fee"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field id="fee-name" label="Fee name" error={errors.name}>
          <Input id="fee-name" value={name} maxLength={60} list="fee-names" autoComplete="off" placeholder={FEE_NAMES[group][0]} aria-invalid={!!errors.name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <datalist id="fee-names">
          {FEE_NAMES[group].map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <Field id="fee-amount" label={group === "yearly" ? "Amount for the whole year" : "Amount"} error={errors.amount ?? errors.oldAmount}>
          <Input id="fee-amount" type="number" inputMode="decimal" min={0} prefix="₹" value={amountText} aria-invalid={!!(errors.amount ?? errors.oldAmount)} onChange={(e) => setAmountText(e.target.value)} />
        </Field>
        <WhichStudents id="fee-which" who={who} both={both} onChange={setBoth} hint={both ? undefined : theirs > 0 ? `${other === "old" ? "Old" : "New"} students pay ${rupees(theirs)}` : `${other === "old" ? "Old" : "New"} students do not pay it`} />
        {separate && (
          <>
            <Field id="fee-due" label="Due date" error={errors.dueDate}>
              <DateBox id="fee-due" label="Due date" value={dueDate} onChange={setDueDate} min={year.startDate} max={year.endDate} invalid={!!errors.dueDate} />
            </Field>
            <Switch checked={optional} onChange={setOptional}>
              Only for students who want it
            </Switch>
          </>
        )}
        {group === "admission" && (
          <Switch checked={refundable} onChange={setRefundable}>
            Returned when the child leaves
          </Switch>
        )}
      </div>
      <ModalError message={problem} />
    </AppModal>
  );
}
