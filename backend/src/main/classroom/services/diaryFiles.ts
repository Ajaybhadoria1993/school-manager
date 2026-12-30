import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { changeableUntil } from "../../requests/constants";
import { pictureType } from "../../onboarding/services/onboarding.service";
import { documentType } from "../../profile/services/resume.service";
import { fileBytes } from "../../storage/storedFiles";
import { resolveUnit } from "../../timetable/services/unit";
import { DiaryFile, DIARY_PARTS, type DiaryPart } from "../models/DiaryFile";
import { accessTo, helperUnits, sameUnit, teacherOfUser, worksOnAllClasses } from "./access";
import type { Caller } from "./leave.service";
import { toDay } from "./calendar.service";

/** A picture is made smaller in the browser before it is sent, so this is roomy for one and holds a worksheet PDF. */
export const MAX_DIARY_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_FILES_PER_PART = 3;

export const DIARY_FILE_NOT_FOUND = () => ApiError.notFound("This photo is not there any more", "DIARY_FILE_NOT_FOUND");

const bad = (code: string, message: string) => ApiError.badRequest(message, code, [{ path: "files", message }]);

export const TOO_BIG = () => bad("DIARY_FILE_TOO_BIG", `The file is bigger than ${MAX_DIARY_FILE_BYTES / (1024 * 1024)} MB. Choose a smaller file.`);
export const TOO_MANY = () => bad("DIARY_FILE_LIMIT", `Class work and homework take up to ${MAX_FILES_PER_PART} files each.`);

/** What the file really is, from its bytes (a PDF or a picture); anything else is refused. */
export function diaryFileType(file: Buffer): string {
  const document = documentType(file);
  const type = document === "application/pdf" ? document : document ? null : pictureType(file);
  if (!type) throw bad("DIARY_FILE_TYPE", "Only a JPG, PNG, WebP or PDF file can be attached.");
  return type;
}

/** The name it came with, without folders or control characters. multer reads it as latin1; a Hindi name arrives as UTF-8 bytes. */
export function diaryFileName(original: string): string {
  const utf8 = Buffer.from(original, "latin1").toString("utf8");
  const plain = (utf8.includes("�") ? original : utf8).split(/[\\/]/).pop() ?? "";
  return plain.replace(/[\u0000-\u001f<>:"|?*]+/g, " ").trim().slice(-120) || "photo";
}

/** One file as the diary's reads show it (never its bytes). */
export interface DiaryFileInfo {
  id: string;
  part: DiaryPart;
  name: string;
  contentType: string;
  size: number;
  /** Until when the person looking may still take it off on their own (they added it, within 15 minutes); absent otherwise. */
  changeableUntil?: string;
}

type Row = { classId: unknown; sectionId?: unknown; subjectId: unknown };
export const diaryKey = (r: Row) => `${String(r.classId)}:${r.sectionId ? String(r.sectionId) : ""}:${String(r.subjectId)}`;

/** The files matching `filter` (one school's), by diaryKey: class work first, then homework, each in the order they were added. */
export async function diaryFilesOf(filter: { tenantId: Types.ObjectId } & Record<string, unknown>, viewerId?: string): Promise<Map<string, DiaryFileInfo[]>> {
  const rows = await DiaryFile.find(filter).select("-data").sort({ _id: 1 }).lean();
  rows.sort((a, b) => DIARY_PARTS.indexOf(a.part) - DIARY_PARTS.indexOf(b.part));
  const byKey = new Map<string, DiaryFileInfo[]>();
  for (const f of rows) {
    const key = diaryKey(f);
    const until = changeableUntil(f, viewerId);
    byKey.set(key, [...(byKey.get(key) ?? []), { id: f._id.toString(), part: f.part, name: f.fileName, contentType: f.contentType, size: f.size, ...(until ? { changeableUntil: until.toISOString() } : {}) }]);
  }
  return byKey;
}

/** One file to open: for the school, the class's teachers (the helper too). */
export async function diaryFile(tenantId: string, caller: Caller, id: string) {
  const found = await DiaryFile.findOne({ _id: id, tenantId: new Types.ObjectId(tenantId) }).lean();
  if (!found) throw DIARY_FILE_NOT_FOUND();
  if (!worksOnAllClasses(caller, "progress.view")) {
    const teacher = caller.role === "teacher" ? await teacherOfUser(tenantId, caller.userId) : null;
    const helps = teacher ? (await helperUnits(tenantId, teacher._id)).some((u) => sameUnit(u, found)) : false;
    // Throws NOT_YOUR_CLASS for anyone who neither holds the class nor teaches there.
    if (!helps) await accessTo(tenantId, caller, await resolveUnit(tenantId, found.classId.toString(), found.sectionId?.toString() ?? null), [], toDay(found.date));
  }
  return { buffer: await fileBytes(found.storageKey, found.data), fileName: found.fileName, contentType: found.contentType };
}
