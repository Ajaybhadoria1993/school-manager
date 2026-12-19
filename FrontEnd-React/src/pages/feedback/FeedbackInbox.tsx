import { useState } from "react";
import { MessageSquareText } from "lucide-react";
import { Link } from "react-router";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Skeleton } from "../../components/ui/Skeleton";
import { useGetFeedbackInboxQuery, useLazyGetFeedbackInboxQuery } from "../../redux/api/classroomApi";
import type { FeedbackInboxItem, FeedbackInboxPage } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { diaryStamp } from "../../utils/diaryEdits";

/**
 * Feedback Inbox (`/feedback-inbox`, docs/feedback.md): for the school admin and the principal. Every note the teachers wrote about a child, newest first,
 * with the child (their page opens), their class, who wrote it, the day and the time. The first page is read on its own (and again when something
 * changes); Show older adds the pages before it.
 */
export default function FeedbackInboxPage() {
  const first = useGetFeedbackInboxQuery();
  const [loadOlder, older] = useLazyGetFeedbackInboxQuery();
  // The pages read after the first: they stay below it, and the last one says whether there is more.
  // They belong to the first page they were read after: when that is read again (a note was added) they are dropped, or a note that slid off the end of the first page would be in neither.
  const [extraOf, setExtraOf] = useState<{ head: FeedbackInboxPage; items: FeedbackInboxItem[]; more: boolean } | null>(null);

  const head = first.data?.data;
  const extra = extraOf && extraOf.head === head ? extraOf : null;
  const items = head ? [...head.items, ...(extra?.items ?? [])] : [];
  const more = extra ? extra.more : (head?.more ?? false);

  const showOlder = async () => {
    const last = items.at(-1);
    if (!last) return;
    if (!head) return;
    const res = await loadOlder({ before: last.createdAt, beforeId: last.id }).unwrap();
    setExtraOf((now) => ({ head, items: [...(now?.head === head ? now.items : []), ...res.data.items], more: res.data.more }));
  };

  return (
    <div className="space-y-6">
      <StudentFormHeader title="Feedback Inbox" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />

      {first.error ? (
        <Card role="alert" className="p-5 text-sm text-danger">
          {getApiError(first.error)?.message ?? "Could not load the feedback."}
        </Card>
      ) : !head ? (
        <Skeleton className="h-40 rounded-2xl" />
      ) : items.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 px-6 py-12 text-center">
          <span aria-hidden className="flex size-12 items-center justify-center rounded-2xl bg-primary-soft text-primary-deep">
            <MessageSquareText className="size-6" />
          </span>
          <p className="text-sm font-semibold text-foreground-secondary">No feedback yet.</p>
        </Card>
      ) : (
        <>
          <ul className="space-y-3">
            {items.map((note) => (
              <li key={note.id}>
                <Card className="p-4">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Link to={`/school/students/${note.student.id}`} className="text-sm font-bold text-foreground hover:text-primary-deep">
                      {note.student.name}
                    </Link>
                    {note.classLabel && <span className="text-xs font-semibold text-foreground-muted">{note.classLabel}</span>}
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-foreground">{note.text}</p>
                  <p className="mt-2 text-xs font-medium text-foreground-muted">{`${note.author.name} · ${diaryStamp(note.createdAt)}`}</p>
                </Card>
              </li>
            ))}
          </ul>
          {more && (
            <div className="flex justify-center">
              <Button variant="outline" onClick={showOlder} loading={older.isFetching}>
                Show older
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
