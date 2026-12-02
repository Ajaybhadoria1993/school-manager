import { useState } from "react";
import { Copy } from "lucide-react";
import { useCopyFeesMutation } from "../../redux/api/feesApi";
import type { ClassFees } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { countWords, fieldErrorsOf } from "../../utils/fees";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { Field } from "../ui/Field";
import { Select } from "../ui/Select";
import { useToast } from "../ui/toast-context";
import { CheckList } from "./FeeBits";

/** Give other classes the fees and the discount of one class. A class that already has fees is replaced, and the dialog says so first. */
export function CopyFeesDialog({ classes, fromId, toIds = [], onClose }: { classes: ClassFees[]; fromId?: string; toIds?: string[]; onClose: () => void }) {
  const withFees = classes.filter((c) => c.items.length > 0);
  const [from, setFrom] = useState(fromId ?? withFees.find((c) => !toIds.includes(c.id))?.id ?? "");
  const [to, setTo] = useState<string[]>(toIds);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [copy, copying] = useCopyFeesMutation();
  const { push } = useToast();
  const replaced = classes.filter((c) => to.includes(c.id) && c.items.length > 0).map((c) => c.name);

  async function submit() {
    setProblem(null);
    const local: Record<string, string> = {};
    if (!from) local.from = "Choose the class to copy from";
    if (to.length === 0) local.toClassIds = "Choose at least one class";
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    try {
      const made = await copy({ classId: from, toClassIds: to }).unwrap();
      push("success", `Fees copied to ${countWords(made.data.copied, "class", "classes")}`);
      onClose();
    } catch (err) {
      const server = fieldErrorsOf(err, getApiError);
      setErrors(server);
      setProblem(Object.keys(server).length > 0 ? null : (getApiError(err)?.message ?? "Could not copy the fees. Please try again."));
    }
  }

  return (
    <AppModal
      title="Copy fees"
      icon={Copy}
      size="lg"
      busy={copying.isLoading}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={copying.isLoading}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={copying.isLoading}>
            Copy
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field id="copy-from" label="Copy the fees of" error={errors.from}>
          <Select
            id="copy-from"
            value={from}
            placeholder="Choose a class"
            options={withFees.map((c) => ({ value: c.id, label: c.name }))}
            onChange={(v) => {
              setFrom(v);
              setTo((t) => t.filter((id) => id !== v));
            }}
          />
        </Field>
        <Field id="copy-to" label="To these classes" error={errors.toClassIds}>
          <CheckList items={classes.filter((c) => c.id !== from).map((c) => ({ id: c.id, name: c.name, note: c.items.length > 0 ? "has fees" : undefined }))} picked={to} onChange={setTo} label="Classes to copy to" />
        </Field>
        {replaced.length > 0 && (
          <p role="status" className="rounded-xl bg-warning-soft px-3 py-2 text-sm font-medium text-warning">
            {`${replaced.join(", ")} already ${replaced.length === 1 ? "has" : "have"} fees. They will be replaced.`}
          </p>
        )}
      </div>
      <ModalError message={problem} />
    </AppModal>
  );
}
