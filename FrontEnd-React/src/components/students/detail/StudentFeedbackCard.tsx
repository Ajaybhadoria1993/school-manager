import { useState } from "react";
import { MessageSquarePlus, MessageSquareText } from "lucide-react";
import { FeedbackReplies } from "../../feedback/FeedbackReplies";
import { WriteFeedbackDialog } from "../../feedback/WriteFeedbackDialog";
import { feedbackBy } from "../../../utils/feedback";
import { Button } from "../../ui/Button";
import { useAppSelector } from "../../../redux/hooks";
import { useGetStudentFeedbackQuery } from "../../../redux/api/classroomApi";
import { getApiError } from "../../../utils/apiErrors";
import { diaryStamp } from "../../../utils/diaryEdits";
import { FULL_ACCESS_ROLES } from "../../../utils/permissions";
import { Card } from "../../ui/Card";
import { Skeleton } from "../../ui/Skeleton";

/**
 * On a student's page, for the people who run the school (2026-12-18, owner): the notes the child's teachers wrote about them, newest first, each with
 * the teacher's name, the day and the time. The teachers write them in the app; the school writes here too (2026-12-30, Write feedback), and its note
 * goes to the child's class teacher. A parent never sees them.
 */
export function StudentFeedbackCard({ studentId, studentName, writable = false }: { studentId: string; studentName?: string; writable?: boolean }) {
  const [writing, setWriting] = useState(false);
  const user = useAppSelector((state) => state.auth.user);
  const sees = !!user && FULL_ACCESS_ROLES.includes(user.role);
  const res = useGetStudentFeedbackQuery(studentId, { skip: !sees });
  if (!sees) return null;
  const items = res.data?.data.items;

  return (
    <Card className="p-5" role="region" aria-label="Feedback">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-section-heading flex items-center gap-2.5">
          <span aria-hidden className="flex size-9 items-center justify-center rounded-xl bg-primary-soft text-primary-deep">
            <MessageSquareText className="size-4.5" />
          </span>
          Feedback
        </h2>
        {/* A child who left, or who has no class this year, has no class teacher to hear it. */}
        {writable && (
          <Button variant="ghost" size="sm" onClick={() => setWriting(true)}>
            <MessageSquarePlus className="size-4" aria-hidden />
            Write feedback
          </Button>
        )}
      </div>
      {writing && <WriteFeedbackDialog student={{ id: studentId, name: studentName ?? "This child" }} onClose={() => setWriting(false)} />}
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
              <p className="mt-1.5 text-xs font-medium text-foreground-muted">{`${feedbackBy(note.author)} · ${diaryStamp(note.createdAt)}`}</p>
              <FeedbackReplies noteId={note.id} studentId={studentId} replies={note.replies} sharedWith={note.sharedWith} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
