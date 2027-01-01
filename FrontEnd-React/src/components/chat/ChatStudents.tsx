import { useState } from "react";
import { useGetChatStudentsQuery } from "../../redux/api/chatApi";
import type { ChatStudent } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";
import { StudentAvatar } from "../students/StudentAvatar";
import { Skeleton } from "../ui/Skeleton";

function StudentRow({ student, active, onPick }: { student: ChatStudent; active: boolean; onPick: () => void }) {
  const parent = student.parentName ? `${student.parentName}${student.relation ? ` (${student.relation})` : ""}` : null;
  return (
    <li>
      <button type="button" data-name={student.name} onClick={onPick} aria-current={active ? "true" : undefined} className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors", active ? "bg-primary-soft" : "hover:bg-surface-muted")}>
        <StudentAvatar name={student.name} seed={student.id} size="sm" className={student.canChat ? undefined : "opacity-40"} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className={cn("truncate text-sm font-bold", student.canChat ? "text-foreground" : "text-foreground-muted")}>{student.name}</span>
            {student.classLabel && <span className="shrink-0 text-[11px] text-foreground-muted">{student.classLabel}</span>}
          </span>
          <span className="block truncate text-xs text-foreground-muted">{[parent, student.note].filter(Boolean).join(" · ")}</span>
        </span>
      </button>
    </li>
  );
}

interface ListProps {
  q: string;
  /** The parent whose conversation is open. */
  chosenId: string | null;
  onPick: (student: ChatStudent) => void;
}

/** One page of the list. Each asks for itself, so the ones above stay as they are when the next one comes. */
function Page({ q, page, chosenId, onPick }: ListProps & { page: number }) {
  const { currentData, isFetching, error } = useGetChatStudentsQuery({ q, page });
  if (!currentData) {
    return <li>{isFetching ? <Skeleton className="m-1 h-32 rounded-xl" /> : <p className="px-3 py-4 text-center text-sm text-danger">{getApiError(error)?.message ?? "Could not load the students."}</p>}</li>;
  }
  return currentData.data.items.map((s) => <StudentRow key={s.id} student={s} active={!!s.userId && s.userId === chosenId} onPick={() => onPick(s)} />);
}

/** The children whose parents one may write to (docs/chat.md): the school's, or a class teacher's own class. Give it `key={q}`. */
export function ChatStudents({ q, chosenId, onPick }: ListProps) {
  const [pages, setPages] = useState(1);
  const totalPages = useGetChatStudentsQuery({ q, page: 1 }).currentData?.data.totalPages ?? 1;
  return (
    <>
      <ul aria-label="Students" className="space-y-0.5">
        {Array.from({ length: Math.min(pages, totalPages) }, (_, i) => (
          <Page key={i} q={q} page={i + 1} chosenId={chosenId} onPick={onPick} />
        ))}
      </ul>
      {pages < totalPages && (
        <div className="py-2 text-center">
          <button type="button" onClick={() => setPages((n) => n + 1)} className="rounded-lg px-3 py-1.5 text-xs font-bold text-primary hover:bg-surface-muted">
            Show more
          </button>
        </div>
      )}
    </>
  );
}
