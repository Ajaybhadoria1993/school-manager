/** CW & Homework: what a teacher teaches and gives to a class, with photos (docs/teaching-progress.md). */
import { clock12, stamp } from '@/core/utils/dates';
import type { AuthUser } from '@/core/session/types';
import { can } from '@/core/utils/permissions';
import { GRACE_MINUTES } from '@/features/requests/model';

export type DiaryPart = 'taught' | 'homework';
export type DiaryView = 'mine' | 'class';

export interface DiaryFile {
  id: string;
  part: DiaryPart;
  name: string;
  contentType: string;
  size: number;
  /** Mine to take off until then (ISO): I added it, within 15 minutes. */
  changeableUntil?: string;
}

/** One half of a written day: something is given in it, and until when I may still change it on my own. */
export interface DiaryHalf {
  given: boolean;
  /** When it was first given (ISO), a photo too; nothing while it is empty, or from an older server. */
  givenAt?: string;
  /** The school's report only: who gave it, when it was not the row's teacher (two teachers of one subject share its diary). */
  by?: string;
  changeableUntil?: string;
}

export interface Chapter {
  id: string;
  name: string;
  done: boolean;
}

/** One subject of one class on one day. */
export interface DiaryItem {
  classId: string;
  sectionId: string | null;
  classLabel: string;
  subjectId: string;
  subjectName: string;
  teacherName: string | null;
  teacherAway: 'absent' | 'leave' | null;
  times: { start: string; end: string }[];
  due: boolean;
  canWrite: boolean;
  chapters: Chapter[];
  /** The homework can still be written (2026-12-08: until the next school day begins; class work any time). Missing from an older server: yes. */
  homeworkOpen?: boolean;
  entry: {
    id?: string;
    /** How many times it was changed. */
    changes?: number;
    halves?: Record<DiaryPart, DiaryHalf>;
    taught: string;
    homework: string;
    chapterId: string | null;
    writtenBy: { name: string; role: string };
    /** When it was first written, and last changed (ISO). */
    writtenAt: string;
    editedAt: string;
    files?: DiaryFile[];
  } | null;
}

export interface DayDiary {
  date: string;
  holiday: string | null;
  items: DiaryItem[];
}

/** A photo chosen on the phone, waiting for Save. */
export interface NewPhoto {
  uri: string;
  name: string;
  type: string;
}

/** The server's limits (backend: classroom/services/diaryFiles.ts). */
export const MAX_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_FILES_PER_PART = 3;
/** Large enough to read a notebook page, small enough for a slow line. */
export const LONGEST_SIDE = 1600;

export const PART_WORD: Record<DiaryPart, string> = {
  taught: 'Class work',
  homework: 'Homework',
};

/** The same rule as the website: `classwork.manage`, and the server says per subject. */
export const mayWrite = (user: AuthUser, item: DiaryItem) =>
  can(user, 'classwork.manage') && item.canWrite;

/** What Save says first, so the teacher checks the page once more (the website says the same). */
export const SAVE_WORDS = {
  title: 'Save this?',
  message: `You can change it for ${GRACE_MINUTES} minutes after it is first saved. After that it cannot be changed without the school admin's permission.`,
};

/**
 * When a day was written, a line each: one when the class work and the homework were given together, else each with its own date and time.
 * The website says the same (components/classwork/DiaryStamp.tsx).
 */
export function writtenLines(entry: NonNullable<DiaryItem['entry']>): string[] {
  const cw = entry.halves?.taught.givenAt;
  const hw = entry.halves?.homework.givenAt;
  const by = ` by ${entry.writtenBy.name}`;
  if (cw && hw && stamp(cw) !== stamp(hw)) {
    return [
      `Class work written ${stamp(cw)}`,
      `Homework written ${stamp(hw)}${entry.changes ? '' : by}`,
    ];
  }
  return [`Written ${stamp(cw ?? hw ?? entry.writtenAt)}${by}`];
}

export const itemKey = (
  i: Pick<DiaryItem, 'classId' | 'sectionId' | 'subjectId'>,
) => `${i.classId}-${i.sectionId ?? ''}-${i.subjectId}`;

export interface DiaryWords {
  classId: string;
  sectionId: string | null;
  date: string;
  subjectId: string;
  taught: string;
  homework: string;
  chapterId?: string | null;
  chapterDone?: boolean;
}

export interface DiaryPhotos {
  added: Record<DiaryPart, NewPhoto[]>;
  removeFileIds: string[];
}

/**
 * What is sent: the words as they are, or, when photos come or go, a form with the
 * words as JSON in "data" and the new files by half (backend: middleware/uploadDiary.ts).
 */
export function diaryBody(
  words: DiaryWords,
  photos: DiaryPhotos,
): object | FormData {
  const count = photos.added.taught.length + photos.added.homework.length;
  if (count === 0 && photos.removeFileIds.length === 0) {
    return words;
  }
  const form = new FormData();
  form.append(
    'data',
    JSON.stringify({ ...words, removeFileIds: photos.removeFileIds }),
  );
  for (const part of ['taught', 'homework'] as const) {
    for (const photo of photos.added[part]) {
      // React Native sends a file as { uri, name, type }.
      form.append(`${part}Files`, photo as unknown as Blob);
    }
  }
  return form;
}

/** Nothing to save: no words, no chapter, no photo. */
export const nothingToSave = (
  taught: string,
  homework: string,
  chapterId: string,
  photos: number,
) =>
  taught.trim() === '' && homework.trim() === '' && !chapterId && photos === 0;

/** "8:00 AM – 8:40 AM": the times of the subject that day. */
export const dayTimes = (times: DiaryItem['times']) =>
  times.map(t => `${clock12(t.start)} – ${clock12(t.end)}`);
