import { NextFunction, Request, Response } from "express";
import { FEATURE_OFF, disabledFeaturesOf } from "../../features/services/featureAccess.service";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendCreated, sendFile, sendOk } from "../../../utils/response";
import type { ApplyLeaveInput, ChildAttendanceQuery } from "../../classroom/schemas/classroom.schemas";
import { AttendanceService } from "../../classroom/services/attendance.service";
import { LeaveService } from "../../classroom/services/leave.service";
import { WorkService } from "../../classroom/services/work.service";
import type { ChildExamsQuery } from "../../exams/schemas/exams.schemas";
import { PublishService } from "../../exams/services/publish.service";
import { ChildExamsService } from "../../exams/services/view.service";
import { RiderService } from "../../transport/services/rider.service";
import { DocumentsService } from "../../documents/services/documents.service";
import { StudentFeesService } from "../../fees/services/studentFees.service";
import { ParentService } from "../services/parent.service";
import { ParentAuthService } from "../services/parentAuth.service";
import { StudentFileService } from "../../students/services/studentFile.service";
import { sideOf } from "../../students/schemas/students.schemas";
import { StudentPickupService } from "../../studentPickup/services/studentPickup.service";

function who(req: Request): { tenantId: string; userId: string } {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return { tenantId: req.user.tenantId, userId: req.user.userId };
}
const idOf = (req: Request) => String(req.params.id);

export const listSchools = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  return sendOk(res, await ParentAuthService.mySchools(tenantId, userId));
});

export const listChildren = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  return sendOk(res, await ParentService.children(tenantId, userId));
});

export const getChildSpecialDays = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  return sendOk(res, await ParentService.specialDays(tenantId, userId, idOf(req)));
});

export const getChild = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  return sendOk(res, await ParentService.child(tenantId, userId, idOf(req)));
});

export const getChildTimetable = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  return sendOk(res, await ParentService.timetable(tenantId, userId, idOf(req)));
});

// ---- Leave ---------------------------------------------------------------------------------------------------------------------------
export const listChildLeaves = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  return sendOk(res, await LeaveService.ofChild(tenantId, userId, idOf(req)));
});

export const applyLeave = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  return sendCreated(res, await LeaveService.apply(tenantId, userId, idOf(req), req.validatedBody as ApplyLeaveInput), "Leave sent");
});

export const cancelLeave = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  const { id, leaveId } = req.validatedParams as { id: string; leaveId: string };
  return sendOk(res, await LeaveService.cancel(tenantId, userId, id, leaveId), "Leave taken back");
});

// ---- Attendance ----------------------------------------------------------------------------------------------------------------------
export const getChildAttendance = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  return sendOk(res, await AttendanceService.ofChild(tenantId, userId, idOf(req), req.validatedQuery as ChildAttendanceQuery));
});

// ---- Diary and tests -----------------------------------------------------------------------------------------------------------------
export const getChildDiary = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  return sendOk(res, await WorkService.childDiary(tenantId, userId, idOf(req), (req.validatedQuery as { date?: string }).date));
});

export const getChildDiaryFile = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  const { id, fileId } = req.validatedParams as { id: string; fileId: string };
  return sendFile(res, await WorkService.childDiaryFile(tenantId, userId, id, fileId));
});

export const getChildTests = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  return sendOk(res, await WorkService.childTests(tenantId, userId, idOf(req)));
});

// ---- Bus (2026-11-19) -----------------------------------------------------------------------------------------------------------------
export const getChildBus = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  // The child must be this parent's own before anything of their bus is read.
  await ParentService.childOf(tenantId, userId, idOf(req));
  return sendOk(res, await RiderService.forChild(tenantId, idOf(req)));
});

// ---- Fees (2026-11-28): the child's fees, what is paid and the receipts ---------------------------------------------------------------
export const getChildFees = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  await ParentService.childOf(tenantId, userId, idOf(req));
  return sendOk(res, await StudentFeesService.forFamily(tenantId, idOf(req), (req.validatedQuery as { yearId?: string }).yearId));
});

// ---- Documents (2026-11-19): the child's own ID card and exam report card ---------------------------------------------------------------------
export const getChildIdCard = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  await ParentService.childOf(tenantId, userId, idOf(req));
  return sendOk(res, await DocumentsService.idCard(tenantId, idOf(req)));
});

export const getChildReportCard = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  await ParentService.childOf(tenantId, userId, idOf(req));
  // Only once the class teacher has published the class (2026-12-17).
  // The card shows only the results written in a published class (2026-12-18).
  const shows = await PublishService.refuseUnlessPublished(tenantId, idOf(req), (req.validatedQuery as { examId: string }).examId);
  return sendOk(res, await DocumentsService.reportCard(tenantId, idOf(req), (req.validatedQuery as { examId: string }).examId, shows));
});

export const getChildAdmitCard = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  await ParentService.childOf(tenantId, userId, idOf(req));
  return sendOk(res, await DocumentsService.admitCard(tenantId, idOf(req), (req.validatedQuery as { examId: string }).examId));
});

// ---- The child's admission papers (2026-12-27): the parent sees what the school has, and gives what is still missing -------------------------
/**
 * Before a file is read in: the child must be this parent's (404 before 400), and the school must have document upload (a switch of its plan:
 * the parent's reads are never switched off, see refuseSwitchedOff, but giving a paper is the school's paid upload).
 */
export const mayGiveDocument = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const { tenantId, userId } = who(req);
  await ParentService.childOf(tenantId, userId, idOf(req));
  if ((await disabledFeaturesOf(tenantId)).includes("documentUpload")) throw FEATURE_OFF();
  next();
});

export const listChildDocuments = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  await ParentService.childOf(tenantId, userId, idOf(req));
  return sendOk(res, await StudentFileService.forParent(tenantId, idOf(req), userId));
});

export const getChildDocument = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  await ParentService.childOf(tenantId, userId, idOf(req));
  return sendFile(res, await StudentFileService.file(tenantId, idOf(req), String(req.params.key), sideOf(req)));
});

export const saveChildDocument = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  await ParentService.childOf(tenantId, userId, idOf(req));
  return sendOk(res, await StudentFileService.saveByParent(tenantId, userId, idOf(req), String(req.params.key), req.file?.buffer, sideOf(req)), "Uploaded");
});

/** The parent takes off a paper they gave, within 15 minutes of giving it (2026-12-30). */
export const removeChildDocument = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  await ParentService.childOf(tenantId, userId, idOf(req));
  return sendOk(res, await StudentFileService.removeByParent(tenantId, userId, idOf(req), String(req.params.key), sideOf(req)), "Removed");
});

// ---- Pickup (2026-12-27): who took the child home from school, and when, with the photo the school took ---------------------------------
export const listChildPickups = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  await ParentService.childOf(tenantId, userId, idOf(req));
  return sendOk(res, await StudentPickupService.ofChild(tenantId, idOf(req), (req.validatedQuery as { page: number }).page));
});

export const getChildPickupPhoto = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  await ParentService.childOf(tenantId, userId, idOf(req));
  const photo = await StudentPickupService.childPhoto(tenantId, idOf(req), String(req.params.pickupId));
  res.setHeader("Content-Type", photo.contentType);
  res.setHeader("Cache-Control", "private, no-store");
  return res.status(200).send(photo.buffer);
});

// ---- Exams (2026-11-06) ---------------------------------------------------------------------------------------------------------------
export const getChildExams = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  return sendOk(res, await ChildExamsService.get(tenantId, userId, idOf(req), req.validatedQuery as ChildExamsQuery));
});
