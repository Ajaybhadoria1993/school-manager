import { Router } from "express";
import { requireAuth, requireRole } from "../../../../middleware/auth";
import { requirePermission } from "../../../../middleware/permission";
import { validate } from "../../../../middleware/validate";
import { applyLeaveSchema, childAttendanceQuerySchema, childDiaryFileParamsSchema, childDiaryQuerySchema, childLeaveParamsSchema } from "../../../classroom/schemas/classroom.schemas";
import { reportQuerySchema } from "../../../documents/schemas/documents.schemas";
import { childExamsQuerySchema } from "../../../exams/schemas/exams.schemas";
import { accountQuerySchema } from "../../../fees/schemas/fees.schemas";
import { documentKeyParamSchema, fileSideQuerySchema } from "../../../students/schemas/students.schemas";
import { documentFile } from "../../../../middleware/uploadDocument";
import { childPickupParamsSchema, childPickupsQuerySchema } from "../../../studentPickup/schemas/studentPickup.schemas";
import { applyLeave, cancelLeave, getChild, getChildAttendance, getChildBus, getChildDiary, getChildDiaryFile, getChildFees, getChildExams, getChildAdmitCard, getChildIdCard, getChildReportCard, getChildTests, getChildSpecialDays, getChildTimetable, getChildDocument, getChildPickupPhoto, listChildPickups, listChildDocuments, listChildLeaves, mayGiveDocument, removeChildDocument, saveChildDocument, listChildren, listSchools } from "../../controllers/parents.controller";

/**
 * `/api/v1/parent`: what a signed-in parent reads and sends (their children, one child's record, its published timetable, its leave).
 * Parents only; every read and write is of the parent's own children (ParentService.childOf), so anyone else's child is not found.
 */
const router = Router();

// Strict auth: the school must be approved.
router.use(requireAuth, requireRole("parent"));

// The schools this parent's number opens, to move between them (2026-12-20).
router.get("/schools", listSchools);
router.get("/children", listChildren);
router.get("/children/:id", getChild);
router.get("/children/:id/timetable", requirePermission("child.timetable"), getChildTimetable);
// The special days to come for the child (2026-12-04): a function, a PTM, what to bring and pay.
router.get("/children/:id/special-days", requirePermission("child.timetable"), getChildSpecialDays);
// Leave for the child (docs/parent-teacher-flow.md, phase 2): send one, see them, take back one still waiting.
router.get("/children/:id/leaves", requirePermission("child.leave"), listChildLeaves);
router.post("/children/:id/leaves", requirePermission("child.leave"), validate(applyLeaveSchema), applyLeave);
router.post("/children/:id/leaves/:leaveId/cancel", requirePermission("child.leave"), validate(childLeaveParamsSchema, "params"), cancelLeave);
// Attendance (phase 3): the child's days of a month and the year's tally.
router.get("/children/:id/attendance", requirePermission("child.attendance"), validate(childAttendanceQuerySchema, "query"), getChildAttendance);
// The diary of a day and the tests (phases 4 and 5).
router.get("/children/:id/diary", requirePermission("child.diary"), validate(childDiaryQuerySchema, "query"), getChildDiary);
router.get("/children/:id/diary/files/:fileId", requirePermission("child.diary"), validate(childDiaryFileParamsSchema, "params"), getChildDiaryFile);
router.get("/children/:id/tests", requirePermission("child.diary"), getChildTests);
// The exams of the child's class, the child's own results, and this week's exam days (2026-11-06).
router.get("/children/:id/exams", requirePermission("child.exams"), validate(childExamsQuerySchema, "query"), getChildExams);
// The child's school bus: route, stop, who drives, and where it is while it is live (2026-11-19).
router.get("/children/:id/bus", requirePermission("child.transport"), getChildBus);
// The child's fees and receipts (2026-11-28).
router.get("/children/:id/fees", requirePermission("child.fees"), validate(accountQuerySchema, "query"), getChildFees);
// The child's ID card and exam report card, to read and print (2026-11-19).
router.get("/children/:id/id-card", requirePermission("child.documents"), getChildIdCard);
router.get("/children/:id/admit-card", requirePermission("child.documents"), validate(reportQuerySchema, "query"), getChildAdmitCard);
router.get("/children/:id/report-card", requirePermission("child.documents"), validate(reportQuerySchema, "query"), getChildReportCard);
// The child's admission papers (2026-12-27): the list with who gave each and when, one file, and a paper still missing given by the parent.
router.get("/children/:id/documents", requirePermission("child.documents"), listChildDocuments);
router.get("/children/:id/documents/:key", requirePermission("child.documents"), validate(documentKeyParamSchema, "params"), validate(fileSideQuerySchema, "query"), getChildDocument);
router.put("/children/:id/documents/:key", requirePermission("child.documents"), validate(documentKeyParamSchema, "params"), validate(fileSideQuerySchema, "query"), mayGiveDocument, documentFile, saveChildDocument);
// Their own paper, within 15 minutes of giving it (2026-12-30).
router.delete("/children/:id/documents/:key", requirePermission("child.documents"), validate(documentKeyParamSchema, "params"), validate(fileSideQuerySchema, "query"), mayGiveDocument, removeChildDocument);

// Who took the child home, and when (2026-12-27). Not behind a parent permission: a parent always sees who collected their own child.
router.get("/children/:id/pickups", validate(childPickupsQuerySchema, "query"), listChildPickups);
router.get("/children/:id/pickups/:pickupId/photo", validate(childPickupParamsSchema, "params"), getChildPickupPhoto);

export default router;
