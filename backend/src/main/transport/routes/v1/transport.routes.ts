import { Router, type NextFunction, type Request, type Response } from "express";
import { requireAuth } from "../../../../middleware/auth";
import { trackingPingLimiter } from "../../../../middleware/rateLimit";
import { requirePermission, requireSchoolPermission } from "../../../../middleware/permission";
import { validate } from "../../../../middleware/validate";
import { addRider, listRiders, myBus, removeRider, searchStudents } from "../../controllers/riders.controller";
import { driverPing, driverSession, driverToday, driverStop, endTrip, getLive, getSpeeding, handoverRide, issueKey, myTrip, pauseTrip, resumeTrip, revokeKey, startTrip, takeBackRide } from "../../controllers/tracking.controller";
import {
  createCrew,
  createRoute,
  createVehicle,
  deleteCrew,
  deleteRoute,
  deleteVehicle,
  getSummary,
  listCrew,
  listRoutes,
  listVehicles,
  updateCrew,
  updateRoute,
  updateVehicle,
} from "../../controllers/transport.controller";
import {
  addRiderSchema,
  createCrewSchema,
  createRouteSchema,
  createVehicleSchema,
  driverTodaySchema,
  handoverSchema,
  idParamSchema,
  listCrewQuerySchema,
  listRoutesQuerySchema,
  listVehiclesQuerySchema,
  pauseTripSchema,
  pingSchema,
  riderParamsSchema,
  searchStudentsQuerySchema,
  speedingQuerySchema,
  startTripSchema,
  takeBackSchema,
  updateCrewSchema,
  updateRouteSchema,
  updateVehicleSchema,
} from "../../schemas/transport.schemas";

/**
 * `/api/v1/transport`: the school's vehicles, the drivers and attendants, and the routes with their stops. Who may look and who may
 * change follows the school's Permissions (transport.view / transport.manage); a teacher or a parent never reaches these pages.
 */
const router = Router();

// The driver's phone has no sign-in: its private link (the X-Tracking-Link header) is checked inside, so these come BEFORE requireAuth.
router.post("/tracking/session", trackingPingLimiter, driverSession);
router.post("/tracking/ping", trackingPingLimiter, validate(pingSchema), driverPing);
router.post("/tracking/stop", trackingPingLimiter, driverStop);

router.use(requireAuth);

// The driver's own trip from the staff app. No Transport permission: the school naming them the driver of a route is what allows it.
router.get("/my-trip", myTrip);
router.post("/my-trip/start", validate(startTripSchema), startTrip);
router.post("/my-trip/end", endTrip);
router.post("/my-trip/pause", validate(pauseTripSchema), pauseTrip);
router.post("/my-trip/resume", resumeTrip);
router.post("/my-trip/handover", validate(handoverSchema), handoverRide);
router.post("/my-trip/take-back", validate(takeBackSchema), takeBackRide);

// The bus of a teacher or a staff member who rides one (2026-12-15): no Transport permission, the school giving them a route is what allows it.
router.get("/my-bus", myBus);

const see = requireSchoolPermission("transport.view");
const change = requireSchoolPermission("transport.manage");

router.get("/summary", see, getSummary);

router.get("/vehicles", see, validate(listVehiclesQuerySchema, "query"), listVehicles);
router.post("/vehicles", change, validate(createVehicleSchema), createVehicle);
router.put("/vehicles/:id/driver-today", change, validate(idParamSchema, "params"), validate(driverTodaySchema), driverToday);
router.patch("/vehicles/:id", change, validate(idParamSchema, "params"), validate(updateVehicleSchema), updateVehicle);
router.delete("/vehicles/:id", change, validate(idParamSchema, "params"), deleteVehicle);

router.post("/vehicles/:id/tracking-key", change, validate(idParamSchema, "params"), issueKey);
router.delete("/vehicles/:id/tracking-key", change, validate(idParamSchema, "params"), revokeKey);
router.get("/tracking/live", see, getLive);
router.get("/tracking/speeding", see, validate(speedingQuerySchema, "query"), getSpeeding);

router.get("/drivers", see, validate(listCrewQuerySchema, "query"), listCrew);
// A login is a staff record: ticking it needs "add staff" as well as managing transport.
const addStaffToo = (req: Request, res: Response, next: NextFunction) => (req.validatedBody && (req.validatedBody as { giveLogin?: boolean }).giveLogin ? requirePermission("staff.add")(req, res, next) : next());
router.post("/drivers", change, validate(createCrewSchema), addStaffToo, createCrew);
router.patch("/drivers/:id", change, validate(idParamSchema, "params"), validate(updateCrewSchema), updateCrew);
router.delete("/drivers/:id", change, validate(idParamSchema, "params"), deleteCrew);

router.get("/routes", see, validate(listRoutesQuerySchema, "query"), listRoutes);
router.post("/routes", change, validate(createRouteSchema), createRoute);
router.patch("/routes/:id", change, validate(idParamSchema, "params"), validate(updateRouteSchema), updateRoute);
router.delete("/routes/:id", change, validate(idParamSchema, "params"), deleteRoute);

// Which students ride a route and where they board. Seeing the students is part of changing who rides, so all of it is `transport.manage`.
router.get("/routes/:id/riders", change, validate(idParamSchema, "params"), listRiders);
router.post("/routes/:id/riders", change, validate(idParamSchema, "params"), validate(addRiderSchema), addRider);
router.delete("/routes/:id/riders/:studentId", change, validate(riderParamsSchema, "params"), removeRider);
router.get("/students/search", change, validate(searchStudentsQuerySchema, "query"), searchStudents);

export default router;
