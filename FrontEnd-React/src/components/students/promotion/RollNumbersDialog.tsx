import { useId, useState } from "react";
import { Hash } from "lucide-react";
import { Button } from "@heroui/react";
import { useGetStructureQuery } from "../../../redux/api/academicsApi";
import { useGiveRollNumbersMutation } from "../../../redux/api/studentsApi";
import type { RollOrder } from "../../../types";
import { plural } from "../../../utils/academics";
import { useSave } from "../../classes/useSave";
import { AppModal, CancelButton, ModalError } from "../../ui/AppModal";
import { ChipPicker } from "../../ui/ChipPicker";
import { Field } from "../../ui/Field";
import { Select } from "../../ui/Select";
import { useToast } from "../../ui/toast-context";

const SCHOOL = "school";
const ORDERS: { value: RollOrder; label: string }[] = [
  { value: "name", label: "Name, A to Z" },
  { value: "girls", label: "Girls first" },
  { value: "boys", label: "Boys first" },
  { value: "admission", label: "Admission number" },
];

/** Roll numbers for the whole school, or for a class, in one go: every section from 1, in the order chosen. */
export function RollNumbersDialog({ year, missing, onClose }: { year: string; missing: number; onClose: () => void }) {
  const classes = useGetStructureQuery().data?.data.classes ?? [];
  const [give] = useGiveRollNumbersMutation();
  const { push } = useToast();
  const { busy, error, run } = useSave(onClose);
  const [classId, setClassId] = useState(SCHOOL);
  const [order, setOrder] = useState<RollOrder>("name");
  const [onlyMissing, setOnlyMissing] = useState(true);
  const name = useId();

  return (
    <AppModal
      title="Give roll numbers"
      icon={Hash}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} disabled={busy} />
          <Button
            variant="primary"
            isPending={busy}
            onPress={() =>
              void run(async () => {
                const res = await give({ ...(classId === SCHOOL ? {} : { classId }), order, onlyMissing }).unwrap();
                push("success", res.message ?? "Roll numbers given");
              })
            }
          >
            Give roll numbers
          </Button>
        </>
      }
    >
      <p className="text-sm text-foreground-muted">
        {plural(missing, "student")} {missing === 1 ? "doesn't" : "don't"} have a roll number in {year} yet. Each section gets its own numbers: 1, 2, 3...
      </p>
      <Field id="rolls-for" label="For">
        <Select id="rolls-for" value={classId} options={[{ value: SCHOOL, label: "The whole school" }, ...classes.map((c) => ({ value: c.id, label: c.name }))]} onChange={setClassId} />
      </Field>
      <Field id="rolls-order" label="Order" hint={order === "girls" || order === "boys" ? "Then by name, A to Z." : undefined}>
        <ChipPicker label="Order" small value={order} options={ORDERS} onChange={(value) => setOrder(value as RollOrder)} />
      </Field>
      <div role="radiogroup" aria-label="Who gets one" className="space-y-2 text-sm">
        {[
          { value: true, label: "Only students without one", hint: "Existing numbers stay, and new ones continue after them." },
          { value: false, label: "Everyone, starting from 1", hint: "This replaces the current roll numbers." },
        ].map((o) => (
          <label key={String(o.value)} className="flex cursor-pointer items-start gap-2.5">
            <input type="radio" name={name} className="mt-0.5 size-4 accent-primary" checked={onlyMissing === o.value} onChange={() => setOnlyMissing(o.value)} />
            <span>
              <span className="block font-semibold text-foreground">{o.label}</span>
              <span className="block text-xs text-foreground-muted">{o.hint}</span>
            </span>
          </label>
        ))}
      </div>
      <ModalError message={error?.message ?? null} />
    </AppModal>
  );
}
