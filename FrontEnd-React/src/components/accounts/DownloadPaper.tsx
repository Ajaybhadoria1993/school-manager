import { Download } from "lucide-react";
import { useDownloadPaperMutation } from "../../redux/api/accountsApi";
import type { PaperKind } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { Button } from "../ui/Button";
import { useToast } from "../ui/toast-context";

/** One press saves the PDF of a paper (receipt, voucher): for the line of a table. `number` is the paper's own number. */
export function DownloadPaper({ kind, id, number }: { kind: PaperKind; id: string; number: string }) {
  const [download, { isLoading }] = useDownloadPaperMutation();
  const { push } = useToast();

  async function save() {
    try {
      await download({ kind, id, fallbackName: `${number.replace(/[^A-Za-z0-9]+/g, "-")}.pdf` }).unwrap();
    } catch (err) {
      push("error", getApiError(err)?.message ?? "Could not make the PDF. Please try again.");
    }
  }

  return (
    <Button variant="outline" size="sm" aria-label={`Download ${number}`} loading={isLoading} onClick={() => void save()}>
      <Download className="size-4" aria-hidden />
      Download
    </Button>
  );
}
