import type { DayDiaryItem } from "../../types";
import { diaryStamp } from "../../utils/diaryEdits";

/** When the page was written and last changed, and how many changes are left (the server keeps the rule), so the school sees when it was done. */
export function DiaryStamp({ item }: { item: Pick<DayDiaryItem, "entry" | "editsLeft" | "locked"> }) {
  const { entry } = item;
  if (!entry) return null;
  return (
    <p className="space-y-0.5 text-xs text-foreground-muted">
      <span className="block">{`Written ${diaryStamp(entry.writtenAt)} by ${entry.writtenBy.name}`}</span>
      {entry.editedAt !== entry.writtenAt && <span className="block">{`Last changed ${diaryStamp(entry.editedAt)}`}</span>}
      {item.locked ? <span className="block font-semibold">Cannot be changed now</span> : item.editsLeft > 0 ? <span className="block font-semibold text-primary">{`${item.editsLeft} ${item.editsLeft === 1 ? "change" : "changes"} left today`}</span> : null}
    </p>
  );
}
