import { MessageSquareText } from "lucide-react";
import { useAppSelector } from "../../../redux/hooks";
import { useGetStudentFeedbackQuery } from "../../../redux/api/classroomApi";
import { getApiError } from "../../../utils/apiErrors";
import { diaryStamp } from "../../../utils/diaryEdits";
import { FULL_ACCESS_ROLES } from "../../../utils/permissions";
import { Card } from "../../ui/Card";
import { Skeleton } from "../../ui/Skeleton";

/**
 * On a student's page, for the people who run the school (2026-12-18, owner): the notes the child's teachers wrote about them, newest first, each with
 * the teacher's name, the day and the time. The school only reads: the teachers write them in the app. A parent never sees them.
 */
export function StudentFeedbackCard({ studentId }: { studentId: string }) {
  const user = useAppSelector((state) => state.auth.user);
  const sees = !!user && FULL_ACCESS_ROLES.includes(user.role);
  const res = useGetStudentFeedbackQuery(studentId, { skip: !sees });
  if (!sees) return null;
  const items = res.data?.data.items;

  return (
    <Card className="p-5" role="region" aria-label="Feedback">
      <h2 className="text-section-heading flex items-center gap-2.5">
        <span aria-hidden className="flex size-9 items-center justify-center rounded-xl bg-primary-soft text-primary-deep">
          <MessageSquareText className="size-4.5" />
        </span>
        Feedback
      </h2>
      {res.error ? (
        <p className="mt-4 text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the feedback."}</p>
      ) : !items ? (
        <Skeleton className="mt-4 h-16 rounded-xl" />
      ) : items.length === 0 ? (
        <p className="mt-4 text-sm text-foreground-secondary">No feedback yet.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {items.map((note) => (
            <li key={note.id} className="rounded-xl bg-surface-muted px-4 py-3">
              <p className="whitespace-pre-wrap text-sm text-foreground">{note.text}</p>
              <p className="mt-1.5 text-xs font-medium text-foreground-muted">{`${note.author.name} · ${diaryStamp(note.createdAt)}`}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
