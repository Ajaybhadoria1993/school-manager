import { NextFunction, Request, Response } from "express";
import multer from "multer";
import { ApiError } from "../utils/ApiError";
import { fitFiles, MAX_UPLOAD_BYTES } from "../utils/compressPdf";
import { MAX_DIARY_FILE_BYTES, MAX_FILES_PER_PART, TOO_BIG, TOO_MANY } from "../main/classroom/services/diaryFiles";
import { MAX_CHAPTER_FILES } from "../main/exams/models/ExamChapters";
import { TOO_MANY_CHAPTER_FILES } from "../main/exams/services/chapterFiles";

const limits = { fileSize: MAX_UPLOAD_BYTES, fieldSize: 20_000 };
const diary = multer({ storage: multer.memoryStorage(), limits: { ...limits, files: MAX_FILES_PER_PART * 2, fields: 1 } }).fields([
  { name: "taughtFiles", maxCount: MAX_FILES_PER_PART },
  { name: "homeworkFiles", maxCount: MAX_FILES_PER_PART },
]);
const chapters = multer({ storage: multer.memoryStorage(), limits: { ...limits, files: MAX_CHAPTER_FILES, fields: 1 } }).array("files", MAX_CHAPTER_FILES);
const one = multer({ storage: multer.memoryStorage(), limits: { ...limits, files: 1, fields: 0 } }).single("file");

function refusal(err: unknown, tooMany = TOO_MANY) {
  if (!(err instanceof multer.MulterError)) return err;
  if (err.code === "LIMIT_FILE_SIZE") return TOO_BIG();
  if (err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE") return tooMany();
  return ApiError.badRequest("Invalid request data", "VALIDATION_ERROR");
}

/**
 * The diary saved with photos: multipart, its words as JSON in the "data" field and the files in "taughtFiles" and "homeworkFiles".
 * A plain JSON save passes through untouched.
 */
export function diaryFiles(req: Request, res: Response, next: NextFunction) {
  if (!req.is("multipart/form-data")) return next();
  diary(req, res, (err: unknown) => {
    if (err) return next(refusal(err));
    const byPart = (req.files ?? {}) as Record<string, Express.Multer.File[]>;
    return shrink(Object.values(byPart).flat(), req, next);
  });
}

/** An exam's chapters saved with photos of the syllabus: the same shape, the photos in "files". */
export function chapterFiles(req: Request, res: Response, next: NextFunction) {
  if (!req.is("multipart/form-data")) return next();
  chapters(req, res, (err: unknown) => {
    if (err) return next(refusal(err, TOO_MANY_CHAPTER_FILES));
    return shrink((req.files ?? []) as Express.Multer.File[], req, next);
  });
}

/** Compresses the big PDFs, then reads the words. */
function shrink(files: Express.Multer.File[], req: Request, next: NextFunction) {
  fitFiles(files, MAX_DIARY_FILE_BYTES).then((fits) => (fits ? words(req, next) : next(TOO_BIG())), next);
}

/** The words of a multipart save, sent as JSON in "data". */
function words(req: Request, next: NextFunction) {
  try {
    req.body = JSON.parse(String(req.body?.data ?? "{}"));
  } catch {
    return next(ApiError.badRequest("Invalid request data", "VALIDATION_ERROR"));
  }
  next();
}

/** One file in the "file" field (a phone's upload). Compressed by the service, after it has checked the phone's code. */
export function phoneFile(req: Request, res: Response, next: NextFunction) {
  one(req, res, (err: unknown) => next(err ? refusal(err) : undefined));
}
