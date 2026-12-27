import { Request, Response } from "express";
import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendCreated, sendOk } from "../../../utils/response";
import { PickupRegisterQuery, PickupStudentsQuery, ReleaseStudentInput } from "../schemas/studentPickup.schemas";
import { StudentPickupService } from "../services/studentPickup.service";

function caller(req: Request) {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return { tenantId: req.user.tenantId, userId: req.user.userId };
}

export const getPickupClasses = asyncHandler(async (req: Request, res: Response) => sendOk(res, await StudentPickupService.classes(caller(req).tenantId)));
export const getPickupStudents = asyncHandler(async (req: Request, res: Response) => sendOk(res, await StudentPickupService.students(caller(req).tenantId, req.validatedQuery as PickupStudentsQuery)));
/** The chosen child with their parents' photos (2026-12-27): only for one who records pickups. */
export const getPickupFamily = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId } = caller(req);
  const { id } = req.validatedParams as { id: string };
  if (!(await StudentPickupService.studentExists(tenantId, id))) throw ApiError.notFound("This active student is not in the current academic year.", "PICKUP_STUDENT_NOT_FOUND");
  return sendOk(res, await StudentPickupService.family(tenantId, id));
});
export const getPickupRegister = asyncHandler(async (req: Request, res: Response) => sendOk(res, await StudentPickupService.register(caller(req).tenantId, req.validatedQuery as PickupRegisterQuery)));

/** 404 before 400: first confirm this is an active student of the current year, then read the submitted details. */
export const pickupStudentExists = asyncHandler(async (req: Request, _res: Response, next) => {
  const { tenantId } = caller(req);
  const { id } = req.validatedParams as { id: string };
  if (!(await StudentPickupService.studentExists(tenantId, id))) throw ApiError.notFound("This active student is not in the current academic year.", "PICKUP_STUDENT_NOT_FOUND");
  next();
});

export const releaseStudent = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = caller(req);
  const { id } = req.validatedParams as { id: string };
  const result = await StudentPickupService.release(tenantId, userId, id, req.validatedBody as ReleaseStudentInput, req.file);
  return sendCreated(res, result, "Student marked as picked up");
});

export const getPickupPhoto = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId } = caller(req);
  const { id } = req.validatedParams as { id: string };
  if (!Types.ObjectId.isValid(id)) throw ApiError.notFound("Pickup register entry not found.", "PICKUP_NOT_FOUND");
  const photo = await StudentPickupService.photo(tenantId, id);
  res.setHeader("Content-Type", photo.contentType);
  res.setHeader("Content-Disposition", `inline; filename="pickup-${id}.jpg"`);
  res.setHeader("Cache-Control", "private, no-store");
  return res.status(200).send(photo.buffer);
});
