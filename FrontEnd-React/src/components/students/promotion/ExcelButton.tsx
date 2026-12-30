import { Download } from "lucide-react";
import { useDownloadSheetMutation } from "../../../redux/api/studentsApi";
import type { Promotion } from "../../../types";
import { getApiError } from "../../../utils/apiErrors";
import { Button } from "../../ui/Button";
import { useToast } from "../../ui/toast-context";

/** The list as an Excel file (every student, and the classes added up), made from what is saved. `hold`: why it waits, said when it is pressed. */
export function ExcelButton({ list, hold, className }: { list: Pick<Promotion, "id" | "fromYear" | "toYear">; hold?: string; className?: string }) {
  const [download, { isLoading }] = useDownloadSheetMutation();
  const { push } = useToast();
  async function save() {
    if (hold) return push("info", hold);
    try {
      await download({ url: `/students/promotions/${list.id}/export`, fallbackName: "promotion.xlsx" }).unwrap();
      push("success", "The promotion list is downloaded");
    } catch (err) {
      push("error", getApiError(err)?.message ?? "Could not download the list.");
    }
  }
  return (
    <Button size="sm" variant="outline" className={className} loading={isLoading} aria-label={`Download the list of ${list.fromYear.name} in Excel`} onClick={() => void save()}>
      {!isLoading && <Download className="size-4" aria-hidden />}
      Excel
    </Button>
  );
}
