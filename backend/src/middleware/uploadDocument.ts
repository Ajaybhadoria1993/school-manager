import { NextFunction, Request, Response } from "express";
import multer from "multer";
import { ApiError } from "../utils/ApiError";

export const MAX_DOCUMENT_BYTES = 2 * 1024 * 1024;

const document = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_DOCUMENT_BYTES, files: 1, fields: 0 } });

/** One file in the "document" field, kept in memory only while it is checked and stored. */
export function documentFile(req: Request, res: Response, next: NextFunction) {
  document.single("document")(req, res, (err: unknown) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      const tooBig = err.code === "LIMIT_FILE_SIZE";
      const message = tooBig ? `The file is bigger than ${MAX_DOCUMENT_BYTES / (1024 * 1024)} MB. Choose a smaller file.` : "Choose one file.";
      return next(ApiError.badRequest(message, tooBig ? "DOCUMENT_TOO_BIG" : "DOCUMENT_MISSING", [{ path: "document", message }]));
    }
    next(err);
  });
}
