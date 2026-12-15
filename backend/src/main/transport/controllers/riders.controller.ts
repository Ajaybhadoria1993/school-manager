import type { Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendCreated, sendOk } from "../../../utils/response";
import { Types } from "mongoose";
import type { PersonRiderKind } from "../models/PersonRider";
import type { AddRiderInput, PersonBusInput } from "../schemas/transport.schemas";
import { PersonRiderService } from "../services/personRider.service";
import { RiderService } from "../services/rider.service";

const school = (req: Request): string => {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.tenantId;
};
const idOf = (req: Request) => (req.validatedParams as { id: string }).id;

export const listRiders = asyncHandler(async (req: Request, res: Response) => sendOk(res, await RiderService.list(school(req), idOf(req))));
export const addRider = asyncHandler(async (req: Request, res: Response) => sendCreated(res, await RiderService.add(school(req), idOf(req), req.validatedBody as AddRiderInput), "Student added to the route"));
export const removeRider = asyncHandler(async (req: Request, res: Response) => {
  const { id, studentId } = req.validatedParams as { id: string; studentId: string };
  return sendOk(res, await RiderService.remove(school(req), id, studentId), "Student taken off the route");
});

// ---- teachers and staff who ride (2026-12-15) ---------------------------------------------------------------------------------------------
const personBus = (kind: PersonRiderKind) =>
  asyncHandler(async (req: Request, res: Response) => sendOk(res, await PersonRiderService.of(school(req), kind, idOf(req))));
const setPersonBus = (kind: PersonRiderKind) =>
  asyncHandler(async (req: Request, res: Response) => sendOk(res, await PersonRiderService.set(school(req), kind, idOf(req), (req.validatedBody as PersonBusInput).routeId), "Bus saved"));
export const getTeacherBus = personBus("teacher");
export const putTeacherBus = setPersonBus("teacher");
export const getStaffBus = personBus("staff");
export const putStaffBus = setPersonBus("staff");
/** The open routes with their bus and stops, for the School bus box of a teacher or a staff member. */
export const personBusChoices = asyncHandler(async (req: Request, res: Response) => sendOk(res, { items: await RiderService.choices(new Types.ObjectId(school(req))) }));
/** The bus of whoever is signed in (a teacher or a staff member who rides one). No Transport permission: the school giving them a route is what allows it. */
export const myBus = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PersonRiderService.mine(school(req), req.user!.userId)));
export const searchStudents = asyncHandler(async (req: Request, res: Response) => sendOk(res, await RiderService.searchStudents(school(req), (req.validatedQuery as { q: string }).q)));
