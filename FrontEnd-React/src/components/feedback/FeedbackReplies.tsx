import { useState } from "react";
import { CornerDownRight } from "lucide-react";
import { useReplyToFeedbackMutation } from "../../redux/api/classroomApi";
import type { FeedbackReply } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { diaryStamp } from "../../utils/diaryEdits";
import { feedbackBy } from "../../utils/feedback";
import { Button } from "../ui/Button";
import { Textarea } from "../ui/Input";
import { useToast } from "../ui/toast-context";

/**
 * The answers under a note, oldest first, and Reply (2026-12-30, the owner: the class teacher answers what the school wrote, and the school hears it).
 * The others on the note hear a reply on the bell. Shown under a note on the student's page and in the Feedback Inbox.
 */
export function FeedbackReplies({
  noteId,
  studentId,
  replies = [],
  sharedWith = [],
  canReply = true,
}: {
  noteId: string;
  studentId: string;
  replies?: FeedbackReply[];
  sharedWith?: string[];
  /** A staff member given the Inbox only reads it. */
  canReply?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [send, sending] = useReplyToFeedbackMutation();
  const { push } = useToast();

  async function save() {
    setProblem(null);
    if (!text.trim()) return setProblem("Write the reply");
    try {
      await send({ id: noteId, studentId, text: text.trim() }).unwrap();
      push("success", "Reply saved");
      setText("");
      setOpen(false);
    } catch (err) {
      setProblem(getApiError(err)?.message ?? "Could not save. Please try again.");
    }
  }

  return (
    <div className="mt-2 space-y-2">
      {sharedWith.length > 0 && <p className="text-xs text-foreground-muted">{`Also sent to ${sharedWith.join(", ")}`}</p>}
      {replies.length > 0 && (
        <ul className="space-y-2 border-l-2 border-primary/25 pl-3" aria-label="Replies">
          {replies.map((r) => (
            <li key={r.id}>
              <p className="whitespace-pre-wrap text-sm text-foreground">{r.text}</p>
              <p className="mt-0.5 text-xs font-medium text-foreground-muted">{`${feedbackBy(r.author)} · ${diaryStamp(r.createdAt)}`}</p>
            </li>
          ))}
        </ul>
      )}
      {!canReply ? null : open ? (
        <div className="space-y-2">
          <Textarea aria-label="Reply" rows={2} autoFocus value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} />
          {problem && <p className="text-xs font-medium text-danger">{problem}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)} disabled={sending.isLoading}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => void save()} loading={sending.isLoading}>
              Save reply
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
          <CornerDownRight className="size-4" aria-hidden />
          Reply
        </Button>
      )}
    </div>
  );
}
