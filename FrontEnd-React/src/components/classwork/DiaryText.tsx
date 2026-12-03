import type { DayDiaryItem } from "../../types";

/** One half of what was written: the class work (with the chapter taught, when one was named) or the homework; "–" when it was left empty. */
export function DiaryText({ item, part }: { item: DayDiaryItem; part: "work" | "homework" }) {
  if (!item.entry) return null;
  if (part === "homework") return <span className="whitespace-pre-line break-words">{item.entry.homework || "–"}</span>;
  const at = item.chapters.findIndex((c) => c.id === item.entry!.chapterId);
  return (
    <>
      {at >= 0 && <span className="mb-0.5 block text-xs font-semibold text-foreground-muted">{`${at + 1}. ${item.chapters[at].name}`}</span>}
      <span className="block whitespace-pre-line break-words">{item.entry.taught || (at >= 0 ? "" : "–")}</span>
    </>
  );
}
