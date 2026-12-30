import { useState } from "react";
import { Eye, History, RotateCcw } from "lucide-react";
import { useGetPastPromotionQuery, useGetPastPromotionsQuery, useRestorePromotionMutation } from "../../../redux/api/studentsApi";
import type { PastPromotion } from "../../../types";
import { formatDay } from "../../../utils/academicYear";
import { plural } from "../../../utils/academics";
import { getApiError } from "../../../utils/apiErrors";
import { istDay } from "../../../utils/students";
import { AppModal, CancelButton, ModalError } from "../../ui/AppModal";
import { Button } from "../../ui/Button";
import { Skeleton } from "../../ui/Skeleton";
import { useToast } from "../../ui/toast-context";
import { ExcelButton } from "./ExcelButton";
import { ListStudents } from "./ListStudents";
import { useFinder } from "./useFinder";

const titleOf = (list: PastPromotion) => `${list.fromYear.name} to ${list.toYear.name}`;

/** The promotion lists of the years before, to look at and to download; and one cancelled by mistake, to open again. None draws nothing. */
export function EarlierLists() {
  const lists = useGetPastPromotionsQuery().data?.data ?? [];
  const [viewing, setViewing] = useState<PastPromotion | null>(null);
  const [restore, { isLoading }] = useRestorePromotionMutation();
  const { push } = useToast();
  if (lists.length === 0) return null;

  async function openAgain(list: PastPromotion) {
    try {
      const res = await restore(list.id).unwrap();
      push("success", res.message ?? "The list is open again");
    } catch (err) {
      push("error", getApiError(err)?.message ?? "Could not open the list again.");
    }
  }

  return (
    <section aria-label="Earlier lists" className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-card">
      <h2 className="text-section-heading flex items-center gap-2 border-b border-border bg-background px-4 py-3">
        <History className="size-4 text-primary" aria-hidden />
        Earlier lists
      </h2>
      <ul className="divide-y divide-surface-muted">
        {lists.map((list) => {
          const cancelled = list.status === "cancelled";
          const { total, promote, retain, pending, leave } = list.summary;
          return (
            <li key={list.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
              <div className="min-w-0 flex-1 basis-64">
                <p className="font-bold text-foreground">
                  {titleOf(list)}
                  {cancelled && <span className="ml-2 rounded-full bg-surface-muted px-2 py-0.5 text-xs font-bold text-foreground-muted">Cancelled</span>}
                </p>
                {/* A list that was carried out says what was done that day; what became of each since is in View. */}
                <p className="text-foreground-muted">
                  {cancelled
                    ? `${plural(total, "student")}: ${promote} moving up · ${retain} staying${pending > 0 ? ` · ${pending} result pending` : ""} · ${leave} leaving`
                    : `${plural(total, "student")}. When ${list.toYear.name} started: ${promote} moved up · ${retain} stayed${pending > 0 ? ` · ${pending} still pending` : ""} · ${leave} left`}
                </p>
                <p className="text-xs text-foreground-muted">
                  {cancelled ? `Cancelled on ${formatDay(istDay(list.at))}. Made by ${list.createdBy.name}` : list.approvedBy ? `Approved by ${list.approvedBy.name} and carried out on ${formatDay(istDay(list.at))}` : `No list had been approved when ${list.toYear.name} started`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" aria-label={`View the list ${titleOf(list)}`} onClick={() => setViewing(list)}>
                  <Eye className="size-4" aria-hidden />
                  View
                </Button>
                <ExcelButton list={list} />
                {cancelled && (
                  <Button size="sm" loading={isLoading} onClick={() => void openAgain(list)}>
                    {!isLoading && <RotateCcw className="size-4" aria-hidden />}
                    Open again
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {viewing && <ViewDialog list={viewing} onClose={() => setViewing(null)} />}
    </section>
  );
}

/** A list as it was carried out, with what became of each student since. */
function ViewDialog({ list, onClose }: { list: PastPromotion; onClose: () => void }) {
  const finder = useFinder();
  const { data, error } = useGetPastPromotionQuery(list.id);
  return (
    <AppModal title={`Promotion ${titleOf(list)}`} icon={History} size="cover" asks={false} onClose={onClose} footer={<CancelButton look="secondary" onClose={onClose}>Close</CancelButton>}>
      {data ? <ListStudents promotion={data.data} finder={finder} /> : error ? <ModalError message={getApiError(error)?.message ?? "Could not load the list."} /> : <Skeleton className="h-64 rounded-2xl" />}
    </AppModal>
  );
}
