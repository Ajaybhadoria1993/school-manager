import { useState } from "react";
import { IndianRupee } from "lucide-react";
import { useGetFeeAccountQuery } from "../../../redux/api/feesApi";
import { getApiError } from "../../../utils/apiErrors";
import { rupees } from "../../../utils/fees";
import { PaperActions } from "../../accounts/PaperActions";
import { DocumentDialog } from "../../documents/DocumentDialog";
import { PaymentDialog } from "../../fees/AccountDialogs";
import { ReceiptSheet } from "../../fees/FeeSheets";
import { AppModal, ModalError } from "../../ui/AppModal";
import { Skeleton } from "../../ui/Skeleton";

/** "Collect fee" from the leaving window: the usual payment window starting with what is due, then its receipt; Done goes back. */
export function CollectLeavingFee({ studentId, amount, onDone }: { studentId: string; amount: number; onDone: () => void }) {
  const view = { studentId };
  const res = useGetFeeAccountQuery(view);
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const account = res.data?.data;

  if (!account) {
    return (
      <AppModal title="Collect fee" icon={IndianRupee} onClose={onDone}>
        {res.error ? <ModalError message={getApiError(res.error)?.message ?? "Could not load the fees."} /> : <Skeleton className="h-40 rounded-xl" />}
      </AppModal>
    );
  }
  const receipt = account.payments.find((p) => p.id === receiptId);
  if (receipt) {
    return (
      <DocumentDialog
        title={`Receipt ${receipt.number}`}
        onClose={onDone}
        actions={
          <PaperActions
            kind="fee-receipt"
            id={receipt.id}
            fileName={`Receipt-${receipt.number.replace(/[^A-Za-z0-9]+/g, "-")}.pdf`}
            mobile={account.student.guardians.find((g) => g.mobile)?.mobile}
            message={`Fee receipt ${receipt.number} for ${account.student.name}: ${rupees(receipt.amount)}`}
            tellApp={receipt.status === "valid"}
          />
        }
      >
        <ReceiptSheet account={account} payment={receipt} />
      </DocumentDialog>
    );
  }
  // A student who is leaving has no next year: what the school takes is what it takes, nothing is carried forward.
  return <PaymentDialog account={account} view={view} startAmount={amount} askShort={false} onClose={onDone} onSaved={setReceiptId} />;
}
