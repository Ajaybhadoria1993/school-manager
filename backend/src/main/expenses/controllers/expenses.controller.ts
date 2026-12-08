import type { Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendCreated, sendOk } from "../../../utils/response";
import type { CancelInput, ExpenseInput, ListQuery, VendorInput } from "../schemas/expenses.schemas";
import { ExpensesService } from "../services/expenses.service";

const school = (req: Request): string => {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.tenantId;
};
const who = (req: Request): string => {
  if (!req.user) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.userId;
};
const id = (req: Request) => (req.validatedParams as { id: string }).id;
const body = <T>(req: Request) => req.validatedBody as T;

export const expenseExists = asyncHandler(async (req: Request, _res: Response, next) => {
  await ExpensesService.expenseExists(school(req), id(req));
  next();
});
export const vendorExists = asyncHandler(async (req: Request, _res: Response, next) => {
  await ExpensesService.vendorExists(school(req), id(req));
  next();
});

export const getOptions = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ExpensesService.options(school(req))));
export const listExpenses = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ExpensesService.list(school(req), req.validatedQuery as ListQuery)));
export const createExpense = asyncHandler(async (req: Request, res: Response) => sendCreated(res, await ExpensesService.create(school(req), who(req), body<ExpenseInput>(req)), "Expense saved"));
export const getExpense = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ExpensesService.get(school(req), id(req))));
export const cancelExpense = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ExpensesService.cancel(school(req), who(req), id(req), body<CancelInput>(req)), "Expense cancelled"));

export const listVendors = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ExpensesService.vendors(school(req), (req.validatedQuery as { show: "active" | "inactive" | "all" }).show)));
export const addVendor = asyncHandler(async (req: Request, res: Response) => sendCreated(res, await ExpensesService.addVendor(school(req), who(req), body<VendorInput>(req)), "Vendor saved"));
export const changeVendor = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ExpensesService.changeVendor(school(req), id(req), body<VendorInput>(req)), "Vendor saved"));
export const deactivateVendor = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ExpensesService.setVendorActive(school(req), id(req), false)));
export const reactivateVendor = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ExpensesService.setVendorActive(school(req), id(req), true)));
