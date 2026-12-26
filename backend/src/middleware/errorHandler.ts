import { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { env } from "../config/env";
import { ApiError } from "../utils/ApiError";
import { reportError } from "../utils/logger";

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({ success: false, message: `Route not found: ${req.method} ${req.path}`, code: "NOT_FOUND" });
}

function hasProp<K extends string>(value: unknown, key: K): value is Record<K, unknown> {
  return typeof value === "object" && value !== null && key in value;
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ApiError) {
    // A refused phone number is counted by the limiter that stops anyone trying number after number (numberTryLimiter).
    if (err.code === "PHONE_UNAVAILABLE") res.locals.numberRefused = true;
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
      ...(err.code ? { code: err.code } : {}),
      ...(err.details !== undefined ? { details: err.details } : {}),
    });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      message: "Invalid request data",
      code: "VALIDATION_ERROR",
      details: err.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
    });
  }

  // Malformed JSON body.
  if (hasProp(err, "type") && err.type === "entity.parse.failed") {
    return res.status(400).json({ success: false, message: "Request body is not valid JSON", code: "INVALID_JSON" });
  }

  // A body over the limit (413), in a type or charset the server does not read (415) and the like: the body parser's own 4xx answers.
  // The caller's mistake, so the status they earned and no error log (a flood of big bodies must not flood the logs).
  if (hasProp(err, "status") && typeof err.status === "number" && err.status >= 400 && err.status < 500 && hasProp(err, "expose") && err.expose === true) {
    const tooBig = hasProp(err, "type") && err.type === "entity.too.large";
    return res.status(err.status).json({
      success: false,
      message: tooBig ? "The request is too large" : "The request could not be read",
      code: tooBig ? "PAYLOAD_TOO_LARGE" : "BAD_REQUEST",
    });
  }

  // Duplicate value on a unique index.
  if (hasProp(err, "code") && err.code === 11000) {
    return res
      .status(409)
      .json({ success: false, message: "A record with the same unique value already exists", code: "DUPLICATE" });
  }

  // Mongoose could not cast a value to the schema type (e.g. a malformed id): always a bad request.
  if (hasProp(err, "name") && err.name === "CastError") {
    return res.status(400).json({ success: false, message: "Invalid request data", code: "VALIDATION_ERROR" });
  }

  // The school goes along, so the super admin's School health shows the failure under it.
  reportError(err, { method: req.method, path: req.path, userId: req.user?.userId, tenantId: req.user?.tenantId ?? undefined });
  // Never leak internals (query text, stack, library messages) outside development.
  const message = !env.isProduction && err instanceof Error ? err.message : "Internal server error";
  res.status(500).json({ success: false, message, code: "INTERNAL_ERROR" });
}
