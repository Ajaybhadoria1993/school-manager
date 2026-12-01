import { NextFunction, Request, Response } from "express";
import multer from "multer";
import { ApiError } from "../../../utils/ApiError";

export const MAX_PICKUP_PHOTO_BYTES = 300 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_PICKUP_PHOTO_BYTES, files: 1, fields: 4 } });

/** Optional camera photo plus the small text fields in the same multipart request. */
export function pickupPhoto(req: Request, _res: Response, next: NextFunction) {
  upload.single("photo")(req, _res, (err: unknown) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      const tooBig = err.code === "LIMIT_FILE_SIZE";
      const message = tooBig ? `The photo is bigger than ${MAX_PICKUP_PHOTO_BYTES / 1024} KB. Choose a smaller picture.` : "Choose one photo only.";
      return next(ApiError.badRequest(message, tooBig ? "PICKUP_PHOTO_TOO_BIG" : "PICKUP_PHOTO_INVALID", [{ path: "photo", message }]));
    }
    next(err);
  });
}
