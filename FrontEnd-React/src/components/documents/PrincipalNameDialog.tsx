import { useState } from "react";
import { PenLine } from "lucide-react";
import { Button } from "@heroui/react";
import { useGetDocumentSettingsQuery, useSaveDocumentSettingsMutation } from "../../redux/api/documentsApi";
import { getApiError } from "../../utils/apiErrors";
import { useSave } from "../classes/useSave";
import { AppModal, CancelButton, ModalError } from "../ui/AppModal";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";

/** Documents > Principal's name: printed under the principal's line on report cards, admit cards, certificates and letters. */
export function PrincipalNameDialog({ onClose }: { onClose: () => void }) {
  const res = useGetDocumentSettingsQuery();
  const saved = res.data?.data;
  const [typed, setTyped] = useState<string | null>(null);
  const [save] = useSaveDocumentSettingsMutation();
  const { push } = useToast();
  const { busy, error, run } = useSave(onClose);
  const name = typed ?? saved?.principalName ?? "";

  const submit = () =>
    void run(async () => {
      await save({ principalName: name.trim() }).unwrap();
      push("success", "The principal's name is saved.");
    });

  return (
    <AppModal
      title="Principal's name"
      icon={PenLine}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} disabled={busy} />
          <Button variant="primary" onPress={submit} isPending={busy} isDisabled={!saved}>
            Save
          </Button>
        </>
      }
    >
      {saved ? (
        <Field id="principal-name" label="Name" hint="Printed on report cards, admit cards and certificates">
          <Input id="principal-name" value={name} maxLength={80} onChange={(e) => setTyped(e.target.value)} />
        </Field>
      ) : res.error ? (
        <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the name."}</p>
      ) : (
        <Skeleton className="h-16 rounded-xl" aria-busy="true" />
      )}
      <ModalError message={error?.message ?? null} />
    </AppModal>
  );
}
