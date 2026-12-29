import type { DayDiaryItem } from "../../types";
import { diaryStamp } from "../../utils/diaryEdits";
import { changedText } from "../../utils/markHistory";

/** When the page was written, how many times it was changed and when last, so the school sees when it was done. */
export function DiaryStamp({ item }: { item: Pick<DayDiaryItem, "entry"> }) {
  const { entry } = item;
  if (!entry) return null;
  return (
    <p className="space-y-0.5 text-xs text-foreground-muted">
      <span className="block">{`Written ${diaryStamp(entry.writtenAt)} by ${entry.writtenBy.name}`}</span>
      {entry.changes ? (
        <span className="block">{`${changedText(entry.changes)}, last ${diaryStamp(entry.editedAt)}`}</span>
      ) : (
        entry.changes === undefined && entry.editedAt !== entry.writtenAt && <span className="block">{`Last changed ${diaryStamp(entry.editedAt)}`}</span>
      )}
    </p>
  );
}
