import { NextFunction, Request, Response } from "express";
import multer from "multer";
import { ApiError } from "../utils/ApiError";
import { fitFiles, MAX_UPLOAD_BYTES } from "../utils/compressPdf";

export const MAX_DOCUMENT_BYTES = 2 * 1024 * 1024;

const document = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 0 } });

const tooBigError = (maxBytes: number) => {
  const message = `The file is bigger than ${maxBytes / (1024 * 1024)} MB. Choose a smaller file.`;
  return ApiError.badRequest(message, "DOCUMENT_TOO_BIG", [{ path: "document", message }]);
};

/** One file in the "document" field, kept in memory only while it is checked and stored. A big PDF is compressed first. */
export function documentFile(req: Request, res: Response, next: NextFunction) {
  document.single("document")(req, res, (err: unknown) => {
    if (!err) {
      const files = req.file ? [req.file] : [];
      return void fitFiles(files, MAX_DOCUMENT_BYTES).then((fits) => next(fits ? undefined : tooBigError(MAX_DOCUMENT_BYTES)), next);
    }
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") return next(tooBigError(MAX_UPLOAD_BYTES));
      const message = "Choose one file.";
      return next(ApiError.badRequest(message, "DOCUMENT_MISSING", [{ path: "document", message }]));
    }
    next(err);
  });
}
