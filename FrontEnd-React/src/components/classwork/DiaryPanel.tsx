import { useState } from "react";
import { useChangeLock } from "../../hooks/useChangeLock";
import { mayChangeNow } from "../../utils/changeRequests";
import { LockedActions } from "../requests/LockedActions";
import { BookOpenText, ImagePlus, ListOrdered, NotebookPen } from "lucide-react";
import { Button as HeroButton } from "@heroui/react";
import { useGetDiaryQuery, useSaveDiaryMutation } from "../../redux/api/classroomApi";
import { addDays } from "../../utils/calendar";
import { getApiError } from "../../utils/apiErrors";
import { todayInIndia } from "../../utils/students";
import type { DiaryDay, DiaryFile, DiaryPart } from "../../types";
import { confirmWords } from "../../utils/diaryEdits";
import { PART_WORD } from "../../utils/diaryFiles";
import { useSave } from "../classes/useSave";
import { AppModal, ModalError } from "../ui/AppModal";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { ChapterBar } from "../progress/ChapterBar";
import { DateBox } from "../ui/DateBox";
import { Field } from "../ui/Field";
import { useResultModal } from "../ui/ResultModal";
import { Select } from "../ui/Select";
import { Skeleton } from "../ui/Skeleton";
import { ChaptersDialog } from "./ChaptersDialog";
import { DiaryAttachments } from "./DiaryAttachments";
import { DiaryStamp } from "./DiaryStamp";
import { DiaryFileList, DiaryFileView } from "./DiaryFiles";
import { DiaryPhotoPicker } from "./DiaryPhotoPicker";

const areaClass =
  "w-full rounded-lg border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-[#94a3b8] focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/15";

type Subject = DiaryDay["subjects"][number];

/** The "no chapter" row of the Chapter list. */
const NO_CHAPTER = "none";
/** "2. Fractions", or nothing for a chapter that is not in the list. */
function chapterLine(subject: Subject, id: string | null | undefined): string | null {
  const at = subject.chapters.findIndex((c) => c.id === id);
  return at < 0 ? null : `${at + 1}. ${subject.chapters[at].name}`;
}

/** Write one subject's day: the chapter, the class work and the homework (the class's Diary tab, and CW & Homework). */
export function DiaryWriteDialog({ day, subject, classId, sectionId, onClose, onSaved }: { day: Pick<DiaryDay, "label" | "date">; subject: Omit<Subject, "canWrite">; classId: string; sectionId: string | null; onClose: () => void; onSaved: () => void }) {
  const [save] = useSaveDiaryMutation();
  const [taught, setTaught] = useState(subject.entry?.taught ?? "");
  const [homework, setHomework] = useState(subject.entry?.homework ?? "");
  const [chapterId, setChapterId] = useState(subject.entry?.chapterId ?? "");
  const chapter = subject.chapters.find((c) => c.id === chapterId);
  // The tick as the teacher left it; until touched, whether the chosen chapter is finished already.
  const [ticked, setTicked] = useState<boolean | null>(null);
  const finished = ticked ?? !!chapter?.done;
  const [tried, setTried] = useState(false);
  const { busy, error, run } = useSave(() => undefined);
  // Photos: the saved ones to take off and the new ones, all sent with Save. `picking` and `viewing` take the window over for a while.
  const [removed, setRemoved] = useState<string[]>([]);
  const [added, setAdded] = useState<Record<DiaryPart, File[]>>({ taught: [], homework: [] });
  const [picking, setPicking] = useState<DiaryPart | null>(null);
  const [viewing, setViewing] = useState<DiaryFile | null>(null);
  // Before saving: one more look, and whether it can be changed after (the server keeps that rule; this says it).
  const [confirming, setConfirming] = useState(false);
  // A photo saved is locked (docs/requests.md): taking it off takes the school admin, or a request the admin accepted.
  const lock = useChangeLock((subject.entry?.files ?? []).length > 0);
  const saved = (subject.entry?.files ?? []).filter((f) => !removed.includes(f.id));
  const empty = taught.trim() === "" && homework.trim() === "" && !chapter && saved.length + added.taught.length + added.homework.length === 0;

  function send() {
    setTried(true);
    if (empty) return;
    setConfirming(true);
  }

  function saveNow() {
    setConfirming(false);
    void run(async () => {
      // A subject with no chapters sends nothing about them.
      const about = subject.chapters.length === 0 ? {} : chapter ? { chapterId: chapter.id, chapterDone: finished } : { chapterId: null };
      const photos = added.taught.length + added.homework.length > 0 ? { files: added } : {};
      const taken = removed.length > 0 ? { removeFileIds: removed } : {};
      await save({ classId, sectionId, date: day.date, subjectId: subject.subjectId, taught: taught.trim(), homework: homework.trim(), ...about, ...photos, ...taken }).unwrap();
      if (removed.length > 0) lock.refresh();
      onSaved();
    });
  }

  // Class work any time; the homework until the next school day begins (2026-12-08, the server keeps it: HOMEWORK_CLOSED).
  const homeworkOpen = subject.homeworkOpen ?? true;
  const attachments = (part: DiaryPart) => (
    <DiaryAttachments
      part={part}
      closed={part === "homework" && !homeworkOpen}
      saved={saved.filter((f) => f.part === part)}
      added={added[part]}
      onAdd={() => setPicking(part)}
      onOpen={setViewing}
      onRemoveSaved={(f) => setRemoved((ids) => [...ids, f.id])}
      onRemoveAdded={(f) => setAdded((all) => ({ ...all, [part]: all[part].filter((x) => x !== f) }))}
      lockOf={(f) => {
        const target = { kind: "diary_photo" as const, targetId: f.id, part: "photo" };
        const state = lock.stateOf(target, true);
        return mayChangeNow(state) ? null : <LockedActions state={state} target={target} label={`the ${part === "homework" ? "homework" : "class work"} photo`} />;
      }}
    />
  );

  if (confirming) {
    const words = confirmWords(subject.entry, subject.editsLeft);
    return (
      <AppModal
        key="confirm"
        title={words.title}
        icon={NotebookPen}
        onClose={() => setConfirming(false)}
        footer={
          <>
            <HeroButton variant="secondary" onPress={() => setConfirming(false)}>
              Check again
            </HeroButton>
            <HeroButton variant="primary" onPress={saveNow}>
              Save
            </HeroButton>
          </>
        }
      >
        <p className="text-sm text-foreground">{words.message}</p>
        {!lock.decides && added.taught.length + added.homework.length > 0 && (
          <p className="text-sm font-semibold text-foreground">Once saved, a photo cannot be removed without the school admin&apos;s permission.</p>
        )}
      </AppModal>
    );
  }

  // One window at a time: choosing a photo or looking at one takes this window's place, and what was typed waits.
  if (picking || viewing) {
    const back = () => {
      setPicking(null);
      setViewing(null);
    };
    const part = picking;
    return (
      <AppModal
        key="photo"
        title={part ? `${PART_WORD[part][0].toUpperCase()}${PART_WORD[part].slice(1)} photo` : viewing!.name}
        icon={ImagePlus}
        size={viewing ? "lg" : "md"}
        onClose={back}
        footer={
          <HeroButton variant="secondary" onPress={back}>
            Back
          </HeroButton>
        }
      >
        {part ? (
          <DiaryPhotoPicker
            onPick={(file) => {
              setAdded((all) => ({ ...all, [part]: [...all[part], file] }));
              back();
            }}
          />
        ) : (
          <DiaryFileView file={viewing!} />
        )}
      </AppModal>
    );
  }

  return (
    <AppModal
      title={`${subject.subjectName}, ${day.label}`}
      icon={NotebookPen}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <HeroButton variant="secondary" onPress={onClose} isDisabled={busy}>
            Cancel
          </HeroButton>
          <HeroButton variant="primary" isPending={busy} onPress={send}>
            Save
          </HeroButton>
        </>
      }
    >
      {subject.chapters.length > 0 && (
        <div className="space-y-2">
          <Field id="diary-chapter" label="Chapter" optional>
            <Select
              id="diary-chapter"
              value={chapterId}
              placeholder="Choose the chapter"
              options={[{ value: NO_CHAPTER, label: "No chapter" }, ...subject.chapters.map((c, i) => ({ value: c.id, label: `${i + 1}. ${c.name}` }))]}
              onChange={(v) => {
                setChapterId(v === NO_CHAPTER ? "" : v);
                setTicked(null);
              }}
            />
          </Field>
          {chapter && (
            <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-foreground">
              <input type="checkbox" className="size-4 accent-primary" checked={finished} onChange={(e) => setTicked(e.target.checked)} />
              Chapter finished
            </label>
          )}
        </div>
      )}
      <Field id="diary-taught" label="Class work (CW)" error={tried && empty ? "Write what was taught or the homework" : undefined}>
        <textarea id="diary-taught" className={areaClass} rows={3} maxLength={500} placeholder="Fractions: adding and subtracting" value={taught} onChange={(e) => setTaught(e.target.value)} />
      </Field>
      {attachments("taught")}
      <Field id="diary-homework" label="Homework (HW)" optional>
        <textarea id="diary-homework" className={areaClass} rows={3} maxLength={500} placeholder="Page 42, sums 1 to 10" value={homework} disabled={!homeworkOpen} onChange={(e) => setHomework(e.target.value)} />
        {!homeworkOpen && <p className="mt-1 text-xs text-foreground-muted">Homework is given on the day, or before the next school day. Class work can still be written.</p>}
      </Field>
      {attachments("homework")}
      <ModalError message={error?.message ?? null} />
    </AppModal>
  );
}

/**
 * A class's diary of a day (docs/parent-teacher-flow.md phase 4): every subject of the class with what was taught and the homework (and
 * who wrote it); the teacher's own subjects (every one for the class teacher) have **Write**, a window; saved, a window says parents see it.
 */
export function DiaryPanel({ classId, sectionId }: { classId: string; sectionId: string | null }) {
  const today = todayInIndia();
  const [date, setDate] = useState(today);
  const res = useGetDiaryQuery({ classId, sectionId, date: date || today });
  const [writing, setWriting] = useState<Subject | null>(null);
  const [listing, setListing] = useState<Subject | null>(null);
  const result = useResultModal();
  const day = res.data?.data;

  return (
    <section aria-label="Diary" className="space-y-4">
      <div className="max-w-sm">
        <Field id="diary-day" label="Day">
          <DateBox
            id="diary-day"
            label="Day"
            value={date}
            onChange={setDate}
            max={today}
            shortcuts={[
              { label: "Today", value: today },
              { label: "Yesterday", value: addDays(today, -1) },
            ]}
          />
        </Field>
      </div>
      {res.isLoading ? (
        <Skeleton className="h-40 rounded-2xl" />
      ) : !day ? (
        <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the diary."}</Card>
      ) : day.subjects.length === 0 ? (
        <Card className="px-5 py-8 text-center text-sm text-foreground-muted">This class has no subjects yet</Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {day.subjects.map((s) => (
            <article key={s.subjectId} aria-label={s.subjectName} className="space-y-2 rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-card">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 font-bold text-foreground">
                  <BookOpenText className="size-4 text-primary" aria-hidden />
                  {s.subjectName}
                </h3>
                {s.canWrite && !s.locked && (
                  <Button variant="outline" size="sm" aria-label={`Write ${s.subjectName}`} onClick={() => setWriting(s)}>
                    <NotebookPen className="size-4" aria-hidden />
                    {s.entry ? "Change" : "Write"}
                  </Button>
                )}
              </div>
              {(s.chapters.length > 0 || s.canWrite) && (
                <div className="flex items-center justify-between gap-3">
                  {s.chapters.length > 0 ? <ChapterBar done={s.chapters.filter((c) => c.done).length} total={s.chapters.length} words="chapters done" className="flex-1" /> : <span />}
                  {s.chapters.some((c) => c.late) && <Badge tone="danger">{s.chapters.filter((c) => c.late).length} late</Badge>}
                  {s.canWrite && (
                    <Button variant="ghost" size="sm" aria-label={s.chapters.length > 0 ? `Chapters of ${s.subjectName}` : `Add chapters of ${s.subjectName}`} onClick={() => setListing(s)}>
                      <ListOrdered className="size-4" aria-hidden />
                      {s.chapters.length > 0 ? "Chapters" : "Add chapters"}
                    </Button>
                  )}
                </div>
              )}
              {s.entry ? (
                <dl className="space-y-1 text-sm">
                  {chapterLine(s, s.entry.chapterId) && (
                    <div>
                      <dt className="text-xs font-semibold uppercase tracking-wide text-foreground-muted">Chapter</dt>
                      <dd className="font-semibold text-foreground">{chapterLine(s, s.entry.chapterId)}</dd>
                    </div>
                  )}
                  {(s.entry.taught || s.entry.files?.some((f) => f.part === "taught")) && (
                    <div>
                      <dt className="text-xs font-semibold uppercase tracking-wide text-foreground-muted">Class work</dt>
                      <dd className="text-foreground">
                        {s.entry.taught}
                        <DiaryFileList files={s.entry.files} part="taught" />
                      </dd>
                    </div>
                  )}
                  {(s.entry.homework || s.entry.files?.some((f) => f.part === "homework")) && (
                    <div>
                      <dt className="text-xs font-semibold uppercase tracking-wide text-foreground-muted">Homework</dt>
                      <dd className="text-foreground">
                        {s.entry.homework}
                        <DiaryFileList files={s.entry.files} part="homework" />
                      </dd>
                    </div>
                  )}
                  <DiaryStamp item={s} />
                </dl>
              ) : (
                <p className="text-sm text-foreground-muted">Nothing written yet</p>
              )}
            </article>
          ))}
        </div>
      )}
      {writing && day && (
        <DiaryWriteDialog
          day={day}
          subject={writing}
          classId={classId}
          sectionId={sectionId}
          onClose={() => setWriting(null)}
          onSaved={() => {
            setWriting(null);
            result.done("Diary saved", `${writing.subjectName} of ${day.label}: the parents of the class see it now.`);
          }}
        />
      )}
      {listing && day && (
        <ChaptersDialog
          subject={listing}
          classId={classId}
          sectionId={sectionId}
          onClose={() => setListing(null)}
          onSaved={() => {
            setListing(null);
            result.done("Chapters saved", `${listing.subjectName} of ${day.label}: the school and the parents see how far it is.`);
          }}
        />
      )}
      {result.modal}
    </section>
  );
}
