/** Which chapter of a class's subject is going on (docs/teaching-progress.md > Syllabus). */
export type ChapterNow = { kind: "none" } | { kind: "done" } | { kind: "going" | "next"; number: number; name: string };

/**
 * The one the class diary taught last and not finished is going on; without that, the first not done: "going on" once one before it is
 * done, only "next" while nothing is.
 */
export function chapterNow(subject: { chapters: readonly { number: number; name: string; done: boolean }[]; current: { number: number; name: string } | null }): ChapterNow {
  if (subject.chapters.length === 0) return { kind: "none" };
  const left = subject.chapters.filter((c) => !c.done);
  if (left.length === 0) return { kind: "done" };
  if (subject.current) return { kind: "going", number: subject.current.number, name: subject.current.name };
  return { kind: left.length < subject.chapters.length ? "going" : "next", number: left[0].number, name: left[0].name };
}

export function chapterWords(now: ChapterNow): string {
  if (now.kind === "none") return "No syllabus yet";
  if (now.kind === "done") return "All chapters done";
  return `${now.kind === "going" ? "Going on" : "Next"}: ${now.number}. ${now.name}`;
}
