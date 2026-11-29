import { useState } from "react";
import { useRemoveFeeItemMutation, useUpdateFeeItemMutation } from "../../redux/api/feesApi";
import type { ClassFees, FeeItem, StudentType } from "../../types";
import { ConfirmModal } from "../classes/ConfirmModal";
import { useToast } from "../ui/toast-context";
import { WhichStudents } from "./FeeBits";

/**
 * A fee taken off a class, from the New student or Old student tab. One both kinds pay can be taken off for the tab's students only (it then
 * asks them nothing); that is chosen to start with where the two amounts differ.
 */
export function RemoveFeeDialog({ klass, item, who, onClose }: { klass: ClassFees; item: FeeItem; who: StudentType; onClose: () => void }) {
  const shared = item.amount > 0 && item.oldAmount > 0;
  const [both, setBoth] = useState(item.amount === item.oldAmount);
  const [remove] = useRemoveFeeItemMutation();
  const [update] = useUpdateFeeItemMutation();
  const { push } = useToast();
  return (
    <ConfirmModal
      title={`Remove ${item.name} from ${klass.name}?`}
      confirmLabel="Remove"
      onClose={onClose}
      onConfirm={async () => {
        if (!shared || both) await remove({ classId: klass.id, itemId: item.id }).unwrap();
        else {
          const { id: itemId, ...kept } = item;
          await update({ classId: klass.id, itemId, body: { ...kept, [who === "old" ? "oldAmount" : "amount"]: 0 } }).unwrap();
        }
        push("success", "Fee removed");
      }}
    >
      {shared && <WhichStudents id="remove-which" who={who} both={both} onChange={setBoth} />}
      <p>Other classes keep it.</p>
    </ConfirmModal>
  );
}
