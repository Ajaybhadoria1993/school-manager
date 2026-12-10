import { useEffect, useState } from "react";
import { FileText, Image } from "lucide-react";
import { useOpenDiaryFileMutation } from "../../redux/api/classroomApi";
import { useOpenChapterFileMutation } from "../../redux/api/examsApi";
import type { DiaryFile, DiaryPart } from "../../types";
import { chipClass, fileWord, PART_WORD } from "../../utils/diaryFiles";
import { AppModal } from "../ui/AppModal";
import { Skeleton } from "../ui/Skeleton";

/** One saved photo or PDF, asked for when it is opened: of the diary, or of an exam's syllabus. */
export function DiaryFileView({ file, from = "diary" }: { file: Pick<DiaryFile, "id" | "name" | "contentType">; from?: "diary" | "syllabus" }) {
  const [openDiary] = useOpenDiaryFileMutation();
  const [openSyllabus] = useOpenChapterFileMutation();
  const open = from === "syllabus" ? openSyllabus : openDiary;
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let gone = false;
    let made = "";
    void open(file.id)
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
  }, [file.id, open]);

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

/** The photos of one half of a day's diary: a button each, opening in a window. */
export function DiaryFileList({ files, part }: { files: DiaryFile[] | undefined; part: DiaryPart }) {
  const [opened, setOpened] = useState<DiaryFile | null>(null);
  const mine = files?.filter((f) => f.part === part) ?? [];
  if (mine.length === 0) return null;
  return (
    <span className="mt-1.5 flex flex-wrap gap-1.5">
      {mine.map((f, i) => {
        const Icon = f.contentType === "application/pdf" ? FileText : Image;
        return (
          <button key={f.id} type="button" className={`${chipClass} cursor-pointer hover:border-primary/40`} aria-label={`Open ${PART_WORD[part]} ${fileWord(f).toLowerCase()} ${i + 1}`} onClick={() => setOpened(f)}>
            <Icon className="size-4 text-primary" aria-hidden />
            {`${fileWord(f)} ${i + 1}`}
          </button>
        );
      })}
      {opened && (
        <AppModal title={opened.name} icon={Image} size="lg" onClose={() => setOpened(null)}>
          <DiaryFileView file={opened} />
        </AppModal>
      )}
    </span>
  );
}
