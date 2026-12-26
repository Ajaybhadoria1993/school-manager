import { Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendOk } from "../../../utils/response";
import { SchoolHealth } from "../services/schoolHealth.service";
import { SchoolLogs, type LogFilter } from "../services/schoolLog.service";

export const getHealth = asyncHandler(async (_req: Request, res: Response) => sendOk(res, await SchoolHealth.overview()));

export const listLogs = asyncHandler(async (req: Request, res: Response) => {
  const { page, ...filter } = req.validatedQuery as LogFilter & { page: number };
  return sendOk(res, await SchoolLogs.list(filter, page));
});

export const countLogs = asyncHandler(async (req: Request, res: Response) => sendOk(res, { count: await SchoolLogs.count(req.validatedQuery as LogFilter) }));

export const recentLogs = asyncHandler(async (_req: Request, res: Response) => sendOk(res, { count: await SchoolLogs.recent() }));

/** Deletes for good every log the filter takes. The screen showed how many first (countLogs) and asked again. */
export const deleteLogs = asyncHandler(async (req: Request, res: Response) => {
  const deleted = await SchoolLogs.remove(req.validatedBody as LogFilter);
  return sendOk(res, { deleted }, `${deleted} ${deleted === 1 ? "log" : "logs"} deleted`);
});

export const deleteLog = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.validatedParams as { id: string };
  if (!(await SchoolLogs.removeOne(id))) throw ApiError.notFound("That log is not here", "LOG_NOT_FOUND");
  return sendOk(res, { deleted: 1 }, "Log deleted");
});
