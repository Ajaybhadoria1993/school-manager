import { maySchool } from "../../../middleware/permission";
import type { Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendCreated, sendOk } from "../../../utils/response";
import type { PersonType } from "../constants";
import type { EditSlipInput, GenerateInput, PayAllInput, PayInput, PeopleQuery, SalaryPaymentInput, StructureInput } from "../schemas/payroll.schemas";
import { PayrollService } from "../services/payroll.service";
import { SalaryPaymentService } from "../services/salaryPayment.service";

const school = (req: Request): string => {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.tenantId;
};
const who = (req: Request): string => {
  if (!req.user) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.userId;
};
/** The school admin and the principal (and whoever was given *payroll.undo*) undo a salary at any time, the others within 24 hours. */
const anyTime = async (req: Request) => !!req.user && maySchool(req.user, "payroll.undo");
const body = <T>(req: Request) => req.validatedBody as T;
const slipId = (req: Request) => (req.validatedParams as { id: string }).id;
const month = (req: Request) => (req.validatedParams as { month: string }).month;
const person = (req: Request) => req.validatedParams as { type: PersonType; id: string };

export const personExists = asyncHandler(async (req: Request, _res: Response, next) => {
  const { type, id } = person(req);
  await PayrollService.personExists(school(req), type, id);
  next();
});
export const slipExists = asyncHandler(async (req: Request, _res: Response, next) => {
  await PayrollService.slipExists(school(req), slipId(req));
  next();
});

export const listPeople = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PayrollService.people(school(req), req.validatedQuery as PeopleQuery, await anyTime(req))));
export const getStructure = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PayrollService.structure(school(req), person(req).type, person(req).id)));
export const setStructure = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PayrollService.setStructure(school(req), who(req), person(req).type, person(req).id, body<StructureInput>(req)), "Salary saved"));

export const getMonth = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PayrollService.month(school(req), month(req))));
export const generateMonth = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PayrollService.generate(school(req), month(req), body<GenerateInput>(req))));
export const payMonth = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PayrollService.payAll(school(req), who(req), month(req), body<PayAllInput>(req)), "Salary paid"));

export const getSlip = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PayrollService.slip(school(req), slipId(req))));
export const editSlip = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PayrollService.edit(school(req), slipId(req), body<EditSlipInput>(req)), "Salary changed"));
export const paySlip = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PayrollService.pay(school(req), who(req), slipId(req), body<PayInput>(req)), "Salary paid"));
export const reopenSlip = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PayrollService.reopen(school(req), who(req), slipId(req), body<{ reason: string }>(req).reason), "Salary opened again"));
export const paymentExists = asyncHandler(async (req: Request, _res: Response, next) => {
  await SalaryPaymentService.exists(school(req), slipId(req));
  next();
});
export const batchExists = asyncHandler(async (req: Request, _res: Response, next) => {
  await SalaryPaymentService.batchExists(school(req), (req.validatedParams as { batch: string }).batch);
  next();
});
export const giveSalary = asyncHandler(async (req: Request, res: Response) => sendCreated(res, await SalaryPaymentService.give(school(req), who(req), body<SalaryPaymentInput>(req)), "Salary paid"));
export const undoSalary = asyncHandler(async (req: Request, res: Response) => sendOk(res, await SalaryPaymentService.undo(school(req), who(req), slipId(req), await anyTime(req)), "Salary undone"));
export const undoSalaryBatch = asyncHandler(async (req: Request, res: Response) => sendOk(res, await SalaryPaymentService.undoBatch(school(req), who(req), (req.validatedParams as { batch: string }).batch, await anyTime(req)), "Salaries undone"));
export const mySlips = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PayrollService.mine(school(req), who(req))));
