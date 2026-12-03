import type { Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendOk } from "../../../utils/response";
import { FULL_ACCESS_ROLES } from "../../permissions/constants";
import type { DashboardQuery, TrendQuery } from "../schemas/dashboard.schemas";
import { SchoolDashboardService } from "../services/schoolDashboard.service";

export const schoolDashboard = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  const { from, to } = (req.validatedQuery ?? {}) as DashboardQuery;
  // The route's permission check has read a staff member's list; the school admin and the principal may do everything.
  const seesStaffLeave = FULL_ACCESS_ROLES.includes(req.user.role) || !!req.user.schoolPermissions?.includes("staffleaves.view");
  return sendOk(res, await SchoolDashboardService.summary(req.user.tenantId, { seesStaffLeave }, from && to ? { from, to } : undefined));
});

export const schoolTrend = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return sendOk(res, await SchoolDashboardService.trend(req.user.tenantId, (req.validatedQuery as TrendQuery).period));
});
