import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { deleteFileRecords } from "../../storage/storedFiles";
import { ExamChapterFile } from "../models/ExamChapterFile";
import { MAX_CHAPTER_FILES } from "../models/ExamChapters";

/** One photo (or PDF) of a syllabus as the reads show it (never its bytes). */
export interface ChapterFileInfo {
  id: string;
  name: string;
  contentType: string;
  size: number;
}

export const TOO_MANY_CHAPTER_FILES = () => {
  const message = `A syllabus takes up to ${MAX_CHAPTER_FILES} photos.`;
  return ApiError.badRequest(message, "CHAPTER_FILE_LIMIT", [{ path: "files", message }]);
};

/** These files of one school, by id; `pick` below reads a version's list from it. */
export async function chapterFileInfos(school: Types.ObjectId, ids: readonly Types.ObjectId[]): Promise<Map<string, ChapterFileInfo>> {
  if (ids.length === 0) return new Map();
  const rows = await ExamChapterFile.find({ tenantId: school, _id: { $in: ids } }).select("fileName contentType size").lean();
  return new Map(rows.map((f) => [f._id.toString(), { id: f._id.toString(), name: f.fileName, contentType: f.contentType, size: f.size }]));
}

export const pickFiles = (infos: Map<string, ChapterFileInfo>, ids: readonly Types.ObjectId[] | undefined): ChapterFileInfo[] =>
  (ids ?? []).flatMap((id) => infos.get(id.toString()) ?? []);

/** The files a version no longer names are removed for good. */
export async function dropFiles(school: Types.ObjectId, before: readonly Types.ObjectId[], now: readonly Types.ObjectId[]): Promise<void> {
  const kept = new Set(now.map(String));
  const gone = before.filter((id) => !kept.has(id.toString()));
  if (gone.length > 0) await deleteFileRecords(ExamChapterFile, { tenantId: school, _id: { $in: gone } });
}
