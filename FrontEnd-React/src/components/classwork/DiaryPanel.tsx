import { useState } from "react";
import { useChangeLock } from "../../hooks/useChangeLock";
import { GRACE_MINUTES, isFresh, mayChangeNow } from "../../utils/changeRequests";
import { ChangeTill } from "../requests/ChangeTill";
import { LockedActions } from "../requests/LockedActions";
import { BookOpenText, ImagePlus, ListOrdered, NotebookPen } from "lucide-react";
import { Button as HeroButton } from "@heroui/react";
import { useGetDiaryQuery, useSaveDiaryMutation } from "../../redux/api/classroomApi";
import { addDays } from "../../utils/calendar";
import { getApiError } from "../../utils/apiErrors";
import { todayInIndia } from "../../utils/students";
import type { ChangeTarget, DiaryDay, DiaryFile, DiaryHalf, DiaryPart, LockState } from "../../types";
import { PART_WORD } from "../../utils/diaryFiles";
import { useSave } from "../classes/useSave";
import { AppModal, CancelButton, ModalError } from "../ui/AppModal";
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
import { DiaryFileView } from "./DiaryFiles";
import { DiaryPhotoPicker } from "./DiaryPhotoPicker";
import { DiaryPreview } from "./DiaryPreview";

const areaClass =
  "w-full rounded-lg border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-[#94a3b8] focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/15";

type Subject = DiaryDay["subjects"][number];

/** The "no chapter" row of the Chapter list. */
const NO_CHAPTER = "none";

/** Under the words of one half: until when they can be changed, or the Request button once they are locked. */
function HalfLock({ half, target, state, open, label }: { half?: DiaryHalf; target: ChangeTarget; state: LockState; open: boolean; label: string }) {
  if (!half?.given || (open && !isFresh(half))) return null;
  return <div className="flex items-center gap-2">{open ? <ChangeTill of={[half]} /> : <LockedActions state={state} target={target} label={label} />}</div>;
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
  // Before saving: one more look, and until when it can be changed after (the server keeps that rule; this says it). The admin is never locked, so not asked.
  const [confirming, setConfirming] = useState(false);
  // Each half and each photo is its giver's to change for 15 minutes (docs/requests.md); then it takes the school admin, or a request the admin accepted.
  const lock = useChangeLock(!!subject.entry);
  const halfOf = (part: DiaryPart) => {
    const half = subject.entry?.halves?.[part];
    const target = { kind: "diary_entry" as const, targetId: subject.entry?.id ?? "", part };
    const state = lock.stateOf(target, !!half?.given && !isFresh(half));
    return { half, target, state, open: mayChangeNow(state) };
  };
  const cw = halfOf("taught");
  const hw = halfOf("homework");
  const saved = (subject.entry?.files ?? []).filter((f) => !removed.includes(f.id));
  const empty = taught.trim() === "" && homework.trim() === "" && !chapter && saved.length + added.taught.length + added.homework.length === 0;

  function send() {
    setTried(true);
    if (empty) return;
    if (lock.decides) saveNow();
    else setConfirming(true);
  }

  function saveNow() {
    setConfirming(false);
    void run(async () => {
      // A subject with no chapters sends nothing about them.
      const about = subject.chapters.length === 0 ? {} : chapter ? { chapterId: chapter.id, chapterDone: finished } : { chapterId: null };
      const photos = added.taught.length + added.homework.length > 0 ? { files: added } : {};
      const taken = removed.length > 0 ? { removeFileIds: removed } : {};
      await save({ classId, sectionId, date: day.date, subjectId: subject.subjectId, taught: taught.trim(), homework: homework.trim(), ...about, ...photos, ...taken }).unwrap();
      lock.refresh();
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
        const state = lock.stateOf(target, !isFresh(f));
        return mayChangeNow(state) ? null : <LockedActions state={state} target={target} label={`the ${part === "homework" ? "homework" : "class work"} photo`} />;
      }}
    />
  );

  if (confirming) {
    return (
      <AppModal
        key="confirm"
        title="Save this?"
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
        <p className="text-sm text-foreground">
          You can change it for <span className="font-semibold">{GRACE_MINUTES} minutes</span> after it is first saved. After that it cannot be changed without the school admin&apos;s permission.
        </p>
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
          <CancelButton look="secondary" onClose={onClose} disabled={busy} />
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
              disabled={!cw.open}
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
        <textarea id="diary-taught" className={areaClass} rows={3} maxLength={500} placeholder="Fractions: adding and subtracting" value={taught} disabled={!cw.open} onChange={(e) => setTaught(e.target.value)} />
      </Field>
      <HalfLock label="the class work" {...cw} />
      {attachments("taught")}
      <Field id="diary-homework" label="Homework (HW)" optional>
        <textarea id="diary-homework" className={areaClass} rows={3} maxLength={500} placeholder="Page 42, sums 1 to 10" value={homework} disabled={!homeworkOpen || !hw.open} onChange={(e) => setHomework(e.target.value)} />
        {!homeworkOpen && <p className="mt-1 text-xs text-foreground-muted">Homework is given on the day, or before the next school day. Class work can still be written.</p>}
      </Field>
      {homeworkOpen && <HalfLock label="the homework" {...hw} />}
      {attachments("homework")}
      <ModalError message={error?.message ?? null} />
    </AppModal>
  );
}

/**
 * A class's diary of a day (docs/parent-teacher-flow.md phase 4): every subject of the class with what was taught and the homework (and
 * who wrote it); the teacher's own subjects (the class teacher too: their own only) have **Write**, a window; saved, a window says parents see it.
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
                <div className="flex shrink-0 flex-wrap justify-end gap-2">
                  <DiaryPreview item={s} classLabel={day.label} name={s.subjectName} />
                  {s.canWrite && (
                    <Button variant="outline" size="sm" aria-label={`Write ${s.subjectName}`} onClick={() => setWriting(s)}>
                      <NotebookPen className="size-4" aria-hidden />
                      {s.entry ? "Change" : "Write"}
                    </Button>
                  )}
                </div>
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
              {s.entry ? <DiaryStamp item={s} /> : <p className="text-sm text-foreground-muted">Nothing written yet</p>}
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
