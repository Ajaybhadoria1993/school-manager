import type { DayDiaryItem } from "../../types";
import { diaryStamp } from "../../utils/diaryEdits";
import { changedText } from "../../utils/markHistory";

/**
 * The date and time the day was written, how many times it was changed and when last, so it is seen when it was done. Class work and homework
 * given at different times say theirs apart (2026-12-30, the owner); the app says the same (`writtenLines`).
 */
export function DiaryStamp({ item }: { item: Pick<DayDiaryItem, "entry"> }) {
  const { entry } = item;
  if (!entry) return null;
  const classWork = entry.halves?.taught.givenAt;
  const homework = entry.halves?.homework.givenAt;
  const apart = !!classWork && !!homework && diaryStamp(classWork) !== diaryStamp(homework);
  const by = ` by ${entry.writtenBy.name}`;
  return (
    <p className="space-y-0.5 text-xs text-foreground-muted">
      {apart ? (
        <>
          <span className="block">{`Class work written ${diaryStamp(classWork)}`}</span>
          <span className="block">{`Homework written ${diaryStamp(homework)}${entry.changes ? "" : by}`}</span>
        </>
      ) : (
        <span className="block">{`Written ${diaryStamp(classWork ?? homework ?? entry.writtenAt)}${by}`}</span>
      )}
      {entry.changes ? (
        <span className="block">{`${changedText(entry.changes)}, last ${diaryStamp(entry.editedAt)}`}</span>
      ) : (
        entry.changes === undefined && entry.editedAt !== entry.writtenAt && <span className="block">{`Last changed ${diaryStamp(entry.editedAt)}`}</span>
      )}
    </p>
  );
}
