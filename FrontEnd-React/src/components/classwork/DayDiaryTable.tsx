import { NotebookPen } from "lucide-react";
import type { DayDiaryItem } from "../../types";
import { joinedTimes, subjectKey } from "../../utils/teachingProgress";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { DiaryStamp } from "./DiaryStamp";
import { DiaryText } from "./DiaryText";

/** "Absent" or "On leave" beside a teacher who was away that day; nothing for one who was not. */
export function AwayBadge({ away }: { away: DayDiaryItem["teacherAway"] }) {
  return away ? <Badge tone={away === "absent" ? "danger" : "warning"}>{away === "absent" ? "Absent" : "On leave"}</Badge> : null;
}

const head = "px-3 py-2.5 first:px-4 last:px-4";
const cell = "px-3 py-3 align-top first:px-4 last:px-4";

/**
 * A day's class work as a table. `by="teacher"`: rows of one class (the subject and who takes it), for the class teacher, who may write.
 * `by="class"`: rows of one teacher (the class and the subject), for the school to look at.
 */
export function DayDiaryTable({ label, items, by, onWrite }: { label: string; items: DayDiaryItem[]; by: "teacher" | "class"; onWrite?: (item: DayDiaryItem) => void }) {
  const writes = !!onWrite && items.some((i) => i.canWrite);
  return (
    <div className="overflow-x-auto">
      <table aria-label={label} className="w-full min-w-[44rem] table-fixed text-sm">
        <thead>
          <tr className="bg-surface-muted text-left text-xs font-bold uppercase tracking-wider text-foreground-muted">
            <th scope="col" className={`${head} w-32`}>
              Time
            </th>
            <th scope="col" className={`${head} w-40`}>
              {by === "teacher" ? "Subject" : "Class"}
            </th>
            <th scope="col" className={`${head} w-40`}>
              {by === "teacher" ? "Teacher" : "Subject"}
            </th>
            <th scope="col" className={head}>
              Class work
            </th>
            <th scope="col" className={head}>
              Homework
            </th>
            {writes && (
              <th scope="col" className={`${head} w-36`}>
                <span className="sr-only">Write</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {items.map((i) => (
            <tr key={subjectKey(i)}>
              <td className={`${cell} whitespace-nowrap text-xs text-foreground-muted`}>
                {i.times.length === 0 ? "–" : joinedTimes(i.times).map((t) => <span key={t.start} className="block">{`${t.start} to ${t.end}`}</span>)}
              </td>
              <td className={`${cell} font-semibold text-foreground`}>{by === "teacher" ? i.subjectName : i.classLabel}</td>
              <td className={cell}>
                {by === "teacher" ? (
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="text-foreground">{i.teacherName ?? "No teacher"}</span>
                    <AwayBadge away={i.teacherAway} />
                  </span>
                ) : (
                  <span className="text-foreground">{i.subjectName}</span>
                )}
              </td>
              {i.entry ? (
                <>
                  <td className={`${cell} text-foreground`}>
                    <DiaryText item={i} part="work" />
                    <span className="mt-1 block">
                      <DiaryStamp item={i} />
                    </span>
                  </td>
                  <td className={`${cell} whitespace-pre-line break-words text-foreground`}>
                    <DiaryText item={i} part="homework" />
                  </td>
                </>
              ) : (
                <td colSpan={2} className={`${cell} font-semibold text-warning`}>
                  Not written yet
                </td>
              )}
              {writes && (
                <td className={`${cell} text-right`}>
                  {i.canWrite && !i.locked && (
                    <Button variant="outline" size="sm" aria-label={`${i.entry ? "Change" : "Write"} ${i.classLabel} ${i.subjectName}`} onClick={() => onWrite!(i)}>
                      <NotebookPen className="size-4" aria-hidden />
                      {i.entry ? "Change" : "Write"}
                    </Button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
