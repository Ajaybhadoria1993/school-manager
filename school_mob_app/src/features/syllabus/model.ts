/**
 * The syllabus of a class's subject: its chapters in order, and which are done
 * (docs/teaching-progress.md > Syllabus). The subject's teacher writes it; the
 * school reads every class's. The same words and rules as the website
 * (FrontEnd-React/src/utils/syllabus.ts and ChaptersDialog.tsx).
 */
export const MAX_CHAPTERS = 60;
export const MAX_CHAPTER_NAME = 50;

export interface SyllabusChapter {
  id: string;
  /** Its place in the list: 1 is the first. */
  number: number;
  name: string;
  done: boolean;
  completedOn: string | null;
  /** Its planned day (set on the website) is gone and it is not done. */
  late: boolean;
}

export interface SubjectSyllabus {
  classId: string;
  sectionId: string | null;
  classLabel: string;
  subjectId: string;
  subjectName: string;
  teacherName: string | null;
  /** The signed-in teacher teaches it (and writes its syllabus). */
  mine: boolean;
  chapters: SyllabusChapter[];
  /** The chapter the class diary taught last, while it is not finished. */
  current: { number: number; name: string } | null;
}

export const doneOf = (chapters: readonly SyllabusChapter[]) =>
  chapters.filter(c => c.done).length;

/** The chapter to complete next: the one the diary is on, else the first not done. */
export const nextOf = ({
  chapters,
  current,
}: Pick<SubjectSyllabus, 'chapters' | 'current'>) =>
  current ?? chapters.find(c => !c.done) ?? null;

/** Where the subject is: "Going on: 2. Kabir", "Next: 1. Surdas" while nothing is done, or that all are done. */
export function nowText(
  row: Pick<SubjectSyllabus, 'chapters' | 'current'>,
): string {
  const now = nextOf(row);
  if (row.chapters.length === 0) {
    return 'No syllabus yet';
  }
  if (!now) {
    return 'All chapters done';
  }
  const going = !!row.current || doneOf(row.chapters) > 0;
  return `${going ? 'Going on' : 'Next'}: ${now.number}. ${now.name}`;
}

/** A chapter as the server takes it: the whole list is sent, in order. */
export interface ChapterInput {
  id?: string;
  name: string;
  done: boolean;
}

export const listOf = (chapters: readonly SyllabusChapter[]): ChapterInput[] =>
  chapters.map(({ id, name, done }) => ({ id, name, done }));

/** One chapter marked done, or not done again; the others as they are. */
export const listMarked = (
  chapters: readonly SyllabusChapter[],
  id: string,
  done: boolean,
): ChapterInput[] =>
  listOf(chapters).map(c => (c.id === id ? { ...c, done } : c));

/** A row of the window: a saved chapter, or a new one (no id). */
export interface ChapterDraft extends ChapterInput {
  key: number;
}

export const draftsOf = (
  chapters: readonly SyllabusChapter[],
): ChapterDraft[] => listOf(chapters).map((c, key) => ({ ...c, key }));

/** At least `total` rows: the ones past a smaller total stay behind, so typing "12" does not lose the names after the "1". */
export function grownTo(rows: ChapterDraft[], total: number): ChapterDraft[] {
  const from = rows.reduce((top, r) => Math.max(top, r.key + 1), 0);
  return [
    ...rows,
    ...Array.from({ length: Math.max(0, total - rows.length) }, (_, i) => ({
      key: from + i,
      name: '',
      done: false,
    })),
  ];
}

/** The saved chapters that this list would take off. */
export function removedBy(
  chapters: readonly SyllabusChapter[],
  rows: readonly ChapterDraft[],
): SyllabusChapter[] {
  const kept = new Set(rows.map(r => r.id));
  return chapters.filter(c => !kept.has(c.id));
}

/** What is saved: a chapter left without a name is "Chapter 3". */
export const inputOf = (rows: readonly ChapterDraft[]): ChapterInput[] =>
  rows.map(({ id, name, done }, i) => ({
    ...(id ? { id } : {}),
    name: name.trim() || `Chapter ${i + 1}`,
    done,
  }));
