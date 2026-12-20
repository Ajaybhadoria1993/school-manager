import { NextFunction, Request, Response } from "express";
import multer from "multer";
import { ApiError } from "../utils/ApiError";
import { fitFiles, MAX_UPLOAD_BYTES } from "../utils/compressPdf";

export const MAX_RESUME_BYTES = 2 * 1024 * 1024;

const document = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 0 } });

const tooBigError = (maxBytes: number) => {
  const message = `The resume is bigger than ${maxBytes / (1024 * 1024)} MB. Choose a smaller file.`;
  return ApiError.badRequest(message, "RESUME_TOO_BIG", [{ path: "resume", message }]);
};

/** One file in the "resume" field, kept in memory only while it is checked and stored. A big PDF is compressed first. */
export function resumeFile(req: Request, res: Response, next: NextFunction) {
  document.single("resume")(req, res, (err: unknown) => {
    if (!err) {
      const files = req.file ? [req.file] : [];
      return void fitFiles(files, MAX_RESUME_BYTES).then((fits) => next(fits ? undefined : tooBigError(MAX_RESUME_BYTES)), next);
    }
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") return next(tooBigError(MAX_UPLOAD_BYTES));
      const message = "Choose one file for the resume.";
      return next(ApiError.badRequest(message, "RESUME_MISSING", [{ path: "resume", message }]));
    }
    next(err);
  });
}
