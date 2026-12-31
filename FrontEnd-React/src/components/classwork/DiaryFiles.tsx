import { useEffect, useRef, useState } from "react";
import { FileText, Image } from "lucide-react";
import { useOpenDiaryFileMutation } from "../../redux/api/classroomApi";
import { useOpenChapterFileMutation } from "../../redux/api/examsApi";
import type { DiaryFile, DiaryPart } from "../../types";
import { chipClass, fileWord, PART_WORD } from "../../utils/diaryFiles";
import { AppModal } from "../ui/AppModal";
import { Skeleton } from "../ui/Skeleton";

/** A saved file's bytes as an address of this page, asked for when it is first shown and let go when it is taken off the screen. */
function useFileUrl(id: string, from: "diary" | "syllabus" = "diary") {
  const [openDiary] = useOpenDiaryFileMutation();
  const [openSyllabus] = useOpenChapterFileMutation();
  const open = from === "syllabus" ? openSyllabus : openDiary;
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let gone = false;
    let made = "";
    void open(id)
      .unwrap()
      .then((address) => {
        if (gone) return URL.revokeObjectURL(address);
        made = address;
        setUrl(address);
      })
      .catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id, open]);

  return { url, failed };
}

/** One saved photo or PDF, asked for when it is opened: of the diary, or of an exam's syllabus. */
export function DiaryFileView({ file, from = "diary" }: { file: Pick<DiaryFile, "id" | "name" | "contentType">; from?: "diary" | "syllabus" }) {
  const { url, failed } = useFileUrl(file.id, from);
  if (failed) return <p className="text-sm text-danger">Could not open this file.</p>;
  if (!url) return <Skeleton className="h-64 rounded-xl" />;
  return (
    <div className="space-y-3">
      {file.contentType === "application/pdf" ? (
        <iframe title={file.name} src={url} className="h-[60vh] w-full rounded-xl border border-border" />
      ) : (
        <img alt={file.name} src={url} className="mx-auto max-h-[65vh] w-auto rounded-xl border border-border" />
      )}
      <a href={url} download={file.name} className="inline-block text-sm font-semibold text-primary underline underline-offset-4">
        Download
      </a>
    </div>
  );
}

/**
 * A photo as a small picture of one size, whatever its shape, so a tall or a wide one does not push the page about. It is asked for when it
 * comes near the screen: "Open all" of a day can hold hundreds, and a person has only so many requests in a quarter of an hour.
 */
function SmallPicture({ id }: { id: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(() => typeof IntersectionObserver === "undefined");

  useEffect(() => {
    if (near || !box.current) return;
    const watch = new IntersectionObserver((seen) => seen.some((s) => s.isIntersecting) && setNear(true), { rootMargin: "200px" });
    watch.observe(box.current);
    return () => watch.disconnect();
  }, [near]);

  return (
    <span ref={box} className="block size-28">
      {near ? <LoadedPicture id={id} /> : <Skeleton className="size-28 rounded-none" />}
    </span>
  );
}

function LoadedPicture({ id }: { id: string }) {
  const { url, failed } = useFileUrl(id);
  if (failed) return <span className="grid size-28 place-items-center px-2 text-center text-xs font-semibold text-danger">Could not open</span>;
  return url ? <img alt="" src={url} className="size-28 object-cover" /> : <Skeleton className="size-28 rounded-none" />;
}

/** The photos of one half of a day's diary as small pictures (a PDF as a button), each opening large in a window. */
export function DiaryFileList({ files, part }: { files: DiaryFile[] | undefined; part: DiaryPart }) {
  const [opened, setOpened] = useState<DiaryFile | null>(null);
  const mine = files?.filter((f) => f.part === part) ?? [];
  if (mine.length === 0) return null;
  return (
    <div className="flex flex-wrap items-start gap-2">
      {mine.map((f, i) => {
        const pdf = f.contentType === "application/pdf";
        return (
          <button
            key={f.id}
            type="button"
            className={pdf ? `${chipClass} cursor-pointer hover:border-primary/40` : "cursor-pointer overflow-hidden rounded-xl border border-border bg-surface hover:border-primary/40 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"}
            aria-label={`Open ${PART_WORD[part]} ${fileWord(f).toLowerCase()} ${i + 1}`}
            onClick={() => setOpened(f)}
          >
            {pdf ? (
              <>
                <FileText className="size-4 text-primary" aria-hidden />
                {`${fileWord(f)} ${i + 1}`}
              </>
            ) : (
              <SmallPicture id={f.id} />
            )}
          </button>
        );
      })}
      {opened && (
        <AppModal title={opened.name} icon={Image} size="lg" onClose={() => setOpened(null)}>
          <DiaryFileView file={opened} />
        </AppModal>
      )}
    </div>
  );
}
