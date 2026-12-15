import type { Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendCreated, sendOk } from "../../../utils/response";
import type { DriverTodayInput, HandoverInput, PingInput } from "../schemas/transport.schemas";
import { SpeedService } from "../services/speed.service";
import { TrackingService } from "../services/tracking.service";
import { TripService } from "../services/trip.service";

const school = (req: Request): string => {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.tenantId;
};
const idOf = (req: Request) => (req.validatedParams as { id: string }).id;

/**
 * The driver's link, sent in the `X-Tracking-Link` header (never in the address, where it would be logged and remembered). Not `Authorization`:
 * a person signed in on the same browser has their own token there.
 */
const linkOf = (req: Request): string | null => {
  const link = req.header("x-tracking-link");
  return link ? link.trim() : null;
};

// ---- the office -------------------------------------------------------------------------------------------------------------------------
export const getLive = asyncHandler(async (req: Request, res: Response) => sendOk(res, await TrackingService.live(school(req))));
export const getSpeeding = asyncHandler(async (req: Request, res: Response) => sendOk(res, await SpeedService.speeding(school(req), (req.validatedQuery as { days: number }).days)));
export const issueKey = asyncHandler(async (req: Request, res: Response) => sendCreated(res, await TrackingService.issueKey(school(req), idOf(req)), "Driver link made"));
export const revokeKey = asyncHandler(async (req: Request, res: Response) => {
  await TrackingService.revokeKey(school(req), idOf(req));
  return sendOk(res, null, "Driver link switched off");
});

// ---- the driver, signed in to the staff app: only their own vehicles -----------------------------------------------------------------------
export const myTrip = asyncHandler(async (req: Request, res: Response) => sendOk(res, await TripService.mine(school(req), req.user!.userId)));
export const startTrip = asyncHandler(async (req: Request, res: Response) => sendCreated(res, await TripService.start(school(req), req.user!.userId, (req.validatedBody as { vehicleId: string }).vehicleId), "Trip started"));
export const endTrip = asyncHandler(async (req: Request, res: Response) => {
  await TripService.end(school(req), req.user!.userId);
  return sendOk(res, null, "Trip ended");
});

export const pauseTrip = asyncHandler(async (req: Request, res: Response) => {
  await TripService.pause(school(req), req.user!.userId, (req.validatedBody as { reason: string }).reason);
  return sendOk(res, null, "Trip paused");
});
export const resumeTrip = asyncHandler(async (req: Request, res: Response) => {
  await TripService.resume(school(req), req.user!.userId);
  return sendOk(res, null, "Trip resumed");
});
export const handoverRide = asyncHandler(async (req: Request, res: Response) => {
  await TripService.handover(school(req), req.user!.userId, req.validatedBody as HandoverInput);
  return sendOk(res, null, "Today's ride given");
});
export const takeBackRide = asyncHandler(async (req: Request, res: Response) => {
  await TripService.takeBack(school(req), req.user!.userId, (req.validatedBody as { vehicleId: string }).vehicleId);
  return sendOk(res, null, "Today's ride taken back");
});

// ---- the driver's phone (no sign-in: the link is the proof) -------------------------------------------------------------------------------
export const driverSession = asyncHandler(async (req: Request, res: Response) => sendOk(res, await TrackingService.session(linkOf(req))));
export const driverPing = asyncHandler(async (req: Request, res: Response) => {
  await TrackingService.ping(linkOf(req), req.validatedBody as PingInput);
  return sendOk(res, null);
});
export const driverStop = asyncHandler(async (req: Request, res: Response) => {
  await TrackingService.stop(linkOf(req));
  return sendOk(res, null, "Trip ended");
});

/** The school puts another driver on a vehicle for today only (an emergency); the reason is optional. */
export const driverToday = asyncHandler(async (req: Request, res: Response) => {
  const id = (req.validatedParams as { id: string }).id;
  return sendOk(res, await TripService.coverToday(school(req), req.user!.userId, id, req.validatedBody as DriverTodayInput), "Driver changed for today");
});
