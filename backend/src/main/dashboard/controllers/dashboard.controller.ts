import type { Request, Response } from "express";
import { isAdminOrGranted } from "../../../middleware/permission";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendOk } from "../../../utils/response";
import { FULL_ACCESS_ROLES } from "../../permissions/constants";
import { PermissionService } from "../../permissions/services/permission.service";
import type { DashboardQuery, ReceptionQuery, TrendQuery } from "../schemas/dashboard.schemas";
import { ReceptionDashboardService } from "../services/receptionDashboard.service";
import { SchoolDashboardService } from "../services/schoolDashboard.service";
import { OfficeDashboardService } from "../services/officeDashboard.service";
import { indiaNow } from "../../../utils/clock";
import { OFFICE_KEYS, RECEPTION_KEYS } from "../constants";

export const schoolDashboard = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  const { from, to } = (req.validatedQuery ?? {}) as DashboardQuery;
  // The route's permission check has read a staff member's list; the school admin and the principal may do everything.
  const all = FULL_ACCESS_ROLES.includes(req.user.role);
  const has = (...keys: string[]) => all || keys.some((k) => !!req.user!.schoolPermissions?.includes(k));
  // "Needs your attention" names only what this person may open: the staff leave, the fees, the inquiries, the salary, the promotion.
  const may = {
    seesStaffLeave: has("staffleaves.view"),
    seesFees: has("fees.view", "fees.collect", "fees.manage"),
    confirmsFees: await PermissionService.mayConfirmFees(req.user),
    seesInquiries: has("inquiries.view"),
    seesPayroll: has("payroll.view", "payroll.manage"),
    seesPromotion: has("promotion.manage"),
    approvesPromotion: await isAdminOrGranted(req.user, "promotion.approve"),
  };
  return sendOk(res, await SchoolDashboardService.summary(req.user.tenantId, may, from && to ? { from, to } : undefined));
});

export const schoolTrend = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  const q = req.validatedQuery as TrendQuery;
  return sendOk(res, await SchoolDashboardService.trend(req.user.tenantId, q.from && q.to ? { from: q.from, to: q.to } : (q.period ?? "week")));
});

/** The money and the inquiries of the days picked: each part only for a person who may open its own page (the route let in anyone with one). */
export const schoolOffice = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  const { from, to } = (req.validatedQuery ?? {}) as DashboardQuery;
  const all = FULL_ACCESS_ROLES.includes(req.user.role);
  const own = req.user.schoolPermissions ?? [];
  const has = (...keys: readonly string[]) => all || keys.some((k) => own.includes(k));
  const today = indiaNow().date;
  const may = { money: has(OFFICE_KEYS.money), inquiries: has(OFFICE_KEYS.inquiries) };
  return sendOk(res, await OfficeDashboardService.summary(req.user.tenantId, may, from ?? today, to ?? today));
});

/** The front desk's day (today when none is asked): each part only for a person who may open its own page (the route let in anyone with one). */
export const receptionDashboard = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  const { date } = (req.validatedQuery ?? {}) as ReceptionQuery;
  const all = FULL_ACCESS_ROLES.includes(req.user.role);
  const own = req.user.schoolPermissions ?? [];
  const has = (key: string) => all || own.includes(key);
  const may = {
    students: has(RECEPTION_KEYS.students),
    teachers: has(RECEPTION_KEYS.teachers),
    staff: has(RECEPTION_KEYS.staff),
    inquiries: has(RECEPTION_KEYS.inquiries),
    fees: has(RECEPTION_KEYS.fees),
    calendar: has(RECEPTION_KEYS.calendar),
  };
  return sendOk(res, await ReceptionDashboardService.today(req.user.tenantId, may, date ?? indiaNow().date));
});
