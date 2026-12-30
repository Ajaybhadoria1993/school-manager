import type { SubjectTargets, TargetLine, TargetWhen } from "../types";
import { shortDay } from "./calendar";

/**
 * Subject targets (docs/teaching-progress.md > Targets): the subject teacher writes "which chapters, by which date, when". It is
 * changed or taken off any time. The app has the same rules (school_mob_app/src/features/targets/model.ts).
 */
export const WHEN_LABEL: Record<TargetWhen, string> = {
  before_month_end: "Before month end",
  month_end: "Month end",
  before_quarterly_exam: "Before quarterly exam",
  before_half_yearly_exam: "Before half-yearly exam",
  before_annual_exam: "Before annual exam",
};
export const WHEN_OPTIONS = (Object.keys(WHEN_LABEL) as TargetWhen[]).map((value) => ({ value, label: WHEN_LABEL[value] }));

/** "Chapter 1 to 4"; a target written before 2026-12-30 says only how many ("4 chapters"). */
export function chaptersText({ from, to, chapters }: Pick<TargetLine, "chapters" | "from" | "to">): string {
  if (from && to) return from === to ? `Chapter ${from}` : `Chapter ${from} to ${to}`;
  return `${chapters} ${chapters === 1 ? "chapter" : "chapters"}`;
}

/** "Chapter 1 to 4 by 30 Sep". */
export const targetText = (line: Pick<TargetLine, "chapters" | "from" | "to" | "by">) => `${chaptersText(line)} by ${shortDay(line.by)}`;

/** The names the teacher wrote, each with its chapter's number: ["1. Poems", "3. Letters"]. */
export const chapterNames = ({ from, names }: Pick<TargetLine, "from" | "names">): string[] => (names ?? []).flatMap((name, i) => (name && from ? [`${from + i}. ${name}`] : []));

/** "1 of 12 chapters done", or null while the subject has no syllabus. */
export const syllabusText = (row: Pick<SubjectTargets, "topicsDone" | "topicsTotal">) => (row.topicsTotal === 0 ? null : `${row.topicsDone} of ${row.topicsTotal} chapters done`);

/** The window's boxes. A name is kept under its chapter's number, so changing the first or the last chapter loses none. */
export interface TargetForm {
  from: string;
  to: string;
  names: Record<number, string>;
  by: string;
  when: TargetWhen | "";
}

export const formOf = (line?: TargetLine): TargetForm => ({
  from: line?.from ? String(line.from) : "",
  to: line?.to ? String(line.to) : "",
  names: Object.fromEntries((line?.names ?? []).map((name, i) => [(line?.from ?? 1) + i, name])),
  by: line?.by ?? "",
  when: line?.when ?? "",
});

const MAX_CHAPTER = 60;
const chapterNo = (text: string) => {
  const n = Number(text);
  return text.trim() && Number.isInteger(n) && n >= 1 && n <= MAX_CHAPTER ? n : null;
};

/** The chapters the two boxes make, [] until they make some. */
export function chaptersOf(form: Pick<TargetForm, "from" | "to">): number[] {
  const from = chapterNo(form.from);
  const to = chapterNo(form.to);
  return from && to && to >= from ? Array.from({ length: to - from + 1 }, (_, i) => from + i) : [];
}

/** Of the chapters chosen: the ones the syllabus names ("3. Shapes"), and the ones whose name can still be written. */
export const bySyllabus = (chapters: number[], syllabus: string[] = []) => ({
  known: chapters.filter((n) => syllabus[n - 1]).map((n) => `${n}. ${syllabus[n - 1]}`),
  unnamed: chapters.filter((n) => !syllabus[n - 1]),
});

/** What is missing or wrong, box by box; empty when it can be saved. */
export function formProblems(form: TargetForm): Partial<Record<"from" | "to" | "by" | "when", string>> {
  const from = chapterNo(form.from);
  const to = chapterNo(form.to);
  return {
    ...(from ? {} : { from: form.from ? `1 to ${MAX_CHAPTER}` : "Enter the first chapter" }),
    ...(!to ? { to: form.to ? `1 to ${MAX_CHAPTER}` : "Enter the last chapter" } : from && to < from ? { to: `${from} or more` } : {}),
    ...(form.by ? {} : { by: "Choose the target date" }),
    ...(form.when ? {} : { when: "Choose when" }),
  };
}

/** A line as the server takes it. */
export type TargetInput = { id?: string; chapters?: number; from?: number; to?: number; names?: string[]; by: string; when: TargetWhen };

export function inputOf(form: TargetForm, id?: string): TargetInput {
  const chapters = chaptersOf(form);
  const names = chapters.map((n) => (form.names[n] ?? "").trim());
  return { ...(id ? { id } : {}), from: chapters[0], to: chapters[chapters.length - 1], ...(names.some(Boolean) ? { names } : {}), by: form.by, when: form.when as TargetWhen };
}

/** A saved line sent back as it is: the server takes the subject's whole list. */
const same = ({ id, chapters, from, to, names, by, when }: TargetLine): TargetInput => ({ id, ...(from && to ? { from, to, ...(names ? { names } : {}) } : { chapters }), by, when });

/** The subject's list with one target added, or changed when it has an id. */
export const listWith = (lines: TargetLine[], input: TargetInput): TargetInput[] => (input.id ? lines.map((l) => (l.id === input.id ? input : same(l))) : [...lines.map(same), input]);
export const listWithout = (lines: TargetLine[], id: string): TargetInput[] => lines.filter((l) => l.id !== id).map(same);
