import { useState, type FormEvent } from "react";
import { Check, ListOrdered, Plus, Undo2 } from "lucide-react";
import { MAX_CHAPTERS, MAX_CHAPTER_NAME } from "../../constants/classwork";
import { useGetMyClassesQuery, useGetTeachingProgressQuery, useSaveSyllabusMutation } from "../../redux/api/classroomApi";
import type { SubjectProgress } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { shortDay } from "../../utils/calendar";
import { cn } from "../../utils/helpers";
import { todayInIndia } from "../../utils/students";
import { chapterNow, chapterWords } from "../../utils/syllabus";
import { ConfirmModal } from "../classes/ConfirmModal";
import { ChapterBar } from "../progress/ChapterBar";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Input } from "../ui/Input";
import { Skeleton } from "../ui/Skeleton";
import { ChaptersDialog } from "./ChaptersDialog";

interface Mine {
  classId: string;
  sectionId: string | null;
  label: string;
  subjectId: string;
  subjectName: string;
}

/** One subject of one class: its chapters, each to complete (or take back), a box to add the next, and the whole list to change. */
function SyllabusCard({ mine, progress, canWrite, reading }: { mine: Mine; progress: SubjectProgress | undefined; canWrite: boolean; reading: boolean }) {
  const [save, { isLoading }] = useSaveSyllabusMutation();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [undoing, setUndoing] = useState<SubjectProgress["chapters"][number] | null>(null);
  const chapters = progress?.chapters ?? [];
  const done = chapters.filter((c) => c.done).length;
  // Until the list is read again after a save, a second change would be written over a stale list.
  const busy = isLoading || reading;
  const title = `${mine.label}, ${mine.subjectName}`;
  const now = chapterNow({ chapters, current: progress?.current ?? null });

  /** The server keeps one list: it is sent whole (a planned day left out stays as it is). */
  const put = (list: { id?: string; name: string; done: boolean }[]) => save({ classId: mine.classId, sectionId: mine.sectionId, subjectId: mine.subjectId, chapters: list }).unwrap();
  async function send(list: { id?: string; name: string; done: boolean }[]) {
    setError(null);
    try {
      await put(list);
      return true;
    } catch (e) {
      setError(getApiError(e)?.message ?? "Could not save the syllabus.");
      return false;
    }
  }
  const kept = () => chapters.map((c) => ({ id: c.id, name: c.name, done: c.done }));
  const marked = (id: string, finished: boolean) => kept().map((c) => (c.id === id ? { ...c, done: finished } : c));

  async function add(event: FormEvent) {
    event.preventDefault();
    const written = name.trim();
    if (!written || busy) return;
    if (await send([...kept(), { name: written, done: false }])) setName("");
  }

  return (
    <Card role="region" aria-label={`Syllabus of ${title}`} className="flex min-w-0 flex-col gap-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-bold text-foreground">{title}</h3>
          <p className="text-sm text-foreground-muted">{chapterWords(now)}</p>
        </div>
        {canWrite && (
          <Button variant="outline" size="sm" aria-label={`Edit the list of ${mine.label} ${mine.subjectName}`} disabled={busy} onClick={() => setEditing(true)}>
            <ListOrdered className="size-4" aria-hidden />
            {chapters.length > 0 ? "Edit list" : "Write syllabus"}
          </Button>
        )}
      </div>

      {chapters.length > 0 && (
        <div className="flex items-end gap-3">
          <ChapterBar done={done} total={chapters.length} words="chapters done" className="flex-1" />
          <p className={cn("shrink-0 text-xs font-bold", done === chapters.length ? "text-success" : "text-warning")}>{`${chapters.length - done} left`}</p>
        </div>
      )}

      {chapters.length > 0 && (
        <ol className="max-h-80 divide-y divide-border overflow-y-auto rounded-xl border border-border">
          {chapters.map((c) => (
            <li key={c.id} aria-label={c.name} className={cn("flex items-center gap-3 px-3 py-2", c.done && "bg-success-soft/50")}>
              <span aria-hidden className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold", c.done ? "bg-success text-primary-foreground" : "bg-surface-muted text-foreground-muted")}>
                {c.done ? <Check className="size-3.5" /> : c.number}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-foreground">{c.name}</span>
                {c.done && <span className="block text-xs text-success">{c.completedOn ? `Done ${shortDay(c.completedOn)}` : "Done"}</span>}
              </span>
              {c.late && <Badge tone="danger">Late</Badge>}
              {canWrite &&
                (c.done ? (
                  <Button variant="ghost" size="sm" className="h-8 px-2.5 text-xs" aria-label={`Undo ${c.name}`} disabled={busy} onClick={() => setUndoing(c)}>
                    Undo
                  </Button>
                ) : (
                  // Blue only on the one to complete next, so it is seen at once.
                  <Button variant={"number" in now && now.number === c.number ? "primary" : "outline"} size="sm" className="h-8 px-2.5 text-xs" aria-label={`Complete ${c.name}`} disabled={busy} onClick={() => void send(marked(c.id, true))}>
                    <Check className="size-4" aria-hidden />
                    Complete
                  </Button>
                ))}
            </li>
          ))}
        </ol>
      )}

      {canWrite && chapters.length < MAX_CHAPTERS && (
        <form onSubmit={(e) => void add(e)} className="mt-auto flex gap-2">
          <div className="min-w-0 flex-1">
            <Input aria-label={`New chapter of ${mine.label} ${mine.subjectName}`} placeholder="Write a chapter" maxLength={MAX_CHAPTER_NAME} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <Button type="submit" disabled={busy || !name.trim()}>
            <Plus className="size-4" aria-hidden />
            Add
          </Button>
        </form>
      )}
      {error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}

      {undoing && (
        <ConfirmModal title="Undo this chapter?" confirmLabel="Yes, undo" icon={Undo2} tone="primary" onConfirm={() => put(marked(undoing.id, false))} onClose={() => setUndoing(null)}>
          <p>
            <span className="font-bold text-foreground">{`${undoing.number}. ${undoing.name}`}</span> will be marked not done.
          </p>
        </ConfirmModal>
      )}
      {editing && <ChaptersDialog subject={{ subjectId: mine.subjectId, subjectName: mine.subjectName, chapters }} classId={mine.classId} sectionId={mine.sectionId} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} />}
    </Card>
  );
}

/** Syllabus & Target > Syllabus (2026-12-05, "Topics" until 2026-12-30): every class and subject the teacher teaches, with its chapters to write and complete. */
export function MySyllabus({ canWrite }: { canWrite: boolean }) {
  const classes = useGetMyClassesQuery();
  const progress = useGetTeachingProgressQuery(todayInIndia(), { refetchOnMountOrArgChange: true });
  const rows = progress.data?.data.rows;
  const mine: Mine[] = (classes.data?.data.items ?? []).flatMap((c) => c.subjects.map((s) => ({ classId: c.classId, sectionId: c.sectionId, label: c.label, subjectId: s.id, subjectName: s.name })));
  const of = (m: Mine) => rows?.find((r) => r.classId === m.classId && r.sectionId === m.sectionId && r.subjectId === m.subjectId);
  const error = classes.error ?? progress.error;

  if (error && (!rows || !classes.data)) return <Card className="px-5 py-10 text-center text-sm text-danger">{getApiError(error)?.message ?? "Could not load the syllabus."}</Card>;
  if (!rows || !classes.data) return <Skeleton className="h-48 rounded-2xl" />;
  if (mine.length === 0) return <Card className="px-5 py-10 text-center text-sm text-foreground-muted">No subject is given to you yet</Card>;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {mine.map((m) => (
        <SyllabusCard key={`${m.classId}:${m.sectionId ?? ""}:${m.subjectId}`} mine={m} progress={of(m)} canWrite={canWrite} reading={progress.isFetching} />
      ))}
    </div>
  );
}
