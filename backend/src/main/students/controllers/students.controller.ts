import { Types } from "mongoose";
import { RiderService } from "../../transport/services/rider.service";
import { staffChoices } from "../services/staffWard";
import { NextFunction, Request, Response } from "express";
import type { ZodTypeAny } from "zod";
import { isAdminOrGranted, loadAccess } from "../../../middleware/permission";
import { validate } from "../../../middleware/validate";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendCreated, sendFile, sendOk } from "../../../utils/response";
import { yearEndInTurn } from "../../academics/services/yearEndQueue";
import { needsForClass, type SchoolNeeds } from "../constants";
import { Guardian } from "../models/Guardian";
import { Student } from "../models/Student";
import { FeeLeavingService, type Leaver } from "../../fees/services/leaving.service";
import { FULL_ACCESS_ROLES } from "../../permissions/constants";
import type {
  AdmitStudentInput,
  ApprovePromotionInput,
  ClassOverviewQuery,
  RollCheckQuery,
  DeactivateStudentsInput,
  ExportStudentsQuery,
  ImportStudentsInput,
  MatchImportInput,
  ListStudentsQuery,
  ListInactiveQuery,
  LookupGuardianInput,
  FormNumberCheckInput,
  MoveStudentInput,
  PromotionQuery,
  ReactivateStudentsInput,
  RejectPromotionInput,
  StartPromotionInput,
  TransferOutInput,
  AddGuardianInput,
  UpdateGuardianInput,
  UpdatePromotionInput,
  BringBackInput,
  CheckResultsInput,
  GiveRollNumbersInput,
  LateResultsInput,
  PromoteWaitingInput,
  ResolveResultInput,
  ShareSectionsInput,
  SubmitPromotionInput,
  UpdateStudentInput,
  UpdateStudentSettingsInput,
  DocumentListInput,
} from "../schemas/students.schemas";
import { sideOf } from "../schemas/students.schemas";
import { StudentSettingsService } from "../services/settings.service";

/** How many students the Export screen's preview shows. */
const EXPORT_PREVIEW_ROWS = 5;
import { AdmissionService } from "../services/admission.service";
import { tellAdmitted } from "../services/admissionMessage";
import { CapacityService } from "../services/capacity.service";
import { RollCheckService } from "../services/rollCheck.service";
import { ClassOverviewService } from "../services/classOverview.service";
import { classNameOf, currentClassNameOf } from "../services/classNames";
import { GuardianService } from "../services/guardian.service";
import { StudentFileService } from "../services/studentFile.service";
import { ImportService } from "../services/import.service";
import { ImportMatchService } from "../services/importMatch.service";
import { GUARDIAN_NOT_FOUND, STUDENT_NOT_FOUND } from "../services/shared";
import { readStudentSheet } from "../services/sheetReader";
import { SpreadsheetService } from "../services/spreadsheet.service";
import { StudentService } from "../services/student.service";
import { PromotionService } from "../services/promotion.service";
import { PromotionAfterService } from "../services/promotionAfter.service";
import { PromotionPastService } from "../services/promotionPast.service";
import { RollNumberService } from "../services/rollNumber.service";
import { StudentStatusService, type StatusActor } from "../services/status.service";

/** The caller's own school, taken from the signed-in user, never from the request. */
function tenantOf(req: Request): string {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.tenantId;
}

const idOf = (req: Request) => (req.validatedParams as { id: string }).id;
const body = <T>(req: Request) => req.validatedBody as T;

/**
 * 404 before 400: a student (or guardian) that is not this school's is "not found" whatever the body says, so a wrong body never
 * tells another school anything. Runs after the id is validated and before the body is.
 */
export const studentExists = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  // An inactive student can be read but not changed (or moved) until they are active again.
  if (!(await Student.exists({ _id: idOf(req), tenantId: tenantOf(req), status: "active" }))) throw STUDENT_NOT_FOUND();
  next();
});

export const guardianExists = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  if (!(await Guardian.exists({ _id: idOf(req), tenantId: tenantOf(req) }))) throw GUARDIAN_NOT_FOUND();
  next();
});

export const listStudents = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await StudentService.list(tenantOf(req), req.validatedQuery as ListStudentsQuery));
});

/** The students with an RTE seat and the ones of a BPL family, by id: every screen puts the tag beside the name from it. */
export const listStudentTags = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await StudentService.tags(tenantOf(req)));
});

export const capacity = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await CapacityService.summary(tenantOf(req)));
});

/** Who has this roll number in the shown year (the one who clashes and the ones of other classes): the form asks while it is typed. */
export const rollCheck = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await RollCheckService.check(tenantOf(req), req.validatedQuery as RollCheckQuery));
});

/** The classes at a glance, filtered by the department, the class or part of a class name (the School Class page). */
export const classOverview = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await ClassOverviewService.get(tenantOf(req), req.validatedQuery as ClassOverviewQuery));
});

export const getStudent = asyncHandler(async (req: Request, res: Response) => sendOk(res, await StudentService.get(tenantOf(req), idOf(req))));

export const admitStudent = asyncHandler(async (req: Request, res: Response) => {
  const student = await AdmissionService.admit(tenantOf(req), body<AdmitStudentInput>(req));
  tellAdmitted(tenantOf(req), student);
  return sendCreated(res, student, `${student.name} admitted (${student.admissionNumber})`);
});

export const updateStudent = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await StudentService.update(tenantOf(req), idOf(req), body<UpdateStudentInput>(req)), "Student updated");
});

export const moveStudent = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await StudentService.move(tenantOf(req), idOf(req), body<MoveStudentInput>(req), { userId: req.user!.userId, role: req.user!.role }), "Class updated");
});

/** Who is calling, for the record of who changed a student's status (the name is read from their account). */
const actorOf = (req: Request): StatusActor => ({ userId: req.user!.userId, role: req.user!.role });

/** What the caller may do about the fees of a student who leaves. */
const leaverOf = async (req: Request): Promise<Leaver> => {
  const user = req.user!;
  const runsSchool = FULL_ACCESS_ROLES.includes(user.role);
  return { userId: user.userId, isAdmin: runsSchool, mayChangeFees: runsSchool || (await loadAccess(user)).permissions.includes("fees.manage") };
};

export const getLeaving = asyncHandler(async (req: Request, res: Response) => sendOk(res, await FeeLeavingService.preview(tenantOf(req), idOf(req), (req.validatedQuery as { upTo?: string }).upTo)));

export const deactivateStudents = asyncHandler(async (req: Request, res: Response) => {
  const { ids, reason, ...fees } = body<DeactivateStudentsInput>(req);
  // Nobody leaves with fees due unless the admin says why: asked before anything is changed.
  const check = await FeeLeavingService.check(tenantOf(req), await leaverOf(req), ids, fees);
  const result = await StudentStatusService.deactivate(tenantOf(req), actorOf(req), ids, reason, null, undefined, check.dues);
  if (result.deactivated > 0) await check.settle();
  return sendOk(res, result, result.deactivated === 1 ? "1 student made inactive" : `${result.deactivated} students made inactive`);
});

export const transferOutStudent = asyncHandler(async (req: Request, res: Response) => {
  const { finalFee, upTo, refund, duesReason, ...to } = body<TransferOutInput>(req);
  const check = await FeeLeavingService.check(tenantOf(req), await leaverOf(req), [idOf(req)], { finalFee, upTo, refund, duesReason });
  const student = await StudentStatusService.transferOut(tenantOf(req), actorOf(req), idOf(req), to, check.dues);
  await check.settle();
  return sendOk(res, student, `${student.name} is transferred to another school`);
});

/** A change of the promotion list waits for the one before it, and for the start of the new year. */
const inTurn = <T>(req: Request, work: () => Promise<T>) => yearEndInTurn(tenantOf(req), work);

/** The open promotion list for the year that waits, or null. */
export const getPromotion = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await PromotionService.get(tenantOf(req), (req.validatedQuery as PromotionQuery).toAcademicYearId));
});

export const startPromotion = asyncHandler(async (req: Request, res: Response) => {
  return sendCreated(res, await inTurn(req, () => PromotionService.start(tenantOf(req), actorOf(req), body<StartPromotionInput>(req).toAcademicYearId)), "The promotion list is ready");
});

export const updatePromotion = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await inTurn(req, () => PromotionService.update(tenantOf(req), idOf(req), body<UpdatePromotionInput>(req))), "Promotion list saved");
});

/** `kept`: how many students a person had decided about against their result, and who were left as they are. */
export const checkResults = asyncHandler(async (req: Request, res: Response) => {
  const { promotion, kept } = await inTurn(req, () => PromotionService.results(tenantOf(req), idOf(req), body<CheckResultsInput>(req)));
  const left = kept === 1 ? ". 1 student marked by hand was left unchanged" : `. ${kept} students marked by hand were left unchanged`;
  return sendOk(res, { ...promotion, kept }, `Results checked${kept > 0 ? left : ""}`);
});

export const shareSections = asyncHandler(async (req: Request, res: Response) => {
  const { promotion, changed, className } = await inTurn(req, () => PromotionService.share(tenantOf(req), idOf(req), body<ShareSectionsInput>(req)));
  const message = changed === 0 ? `${className} is already arranged that way` : `${changed === 1 ? "1 student" : `${changed} students`} in ${className} changed section`;
  return sendOk(res, promotion, message);
});

// ---- After the new year has started -----------------------------------------------------------------------------------------------------

export const getPendingResults = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PromotionAfterService.pending(tenantOf(req))));

export const lateResults = asyncHandler(async (req: Request, res: Response) => {
  const result = await PromotionAfterService.results(tenantOf(req), body<LateResultsInput>(req));
  return sendOk(res, result.pending, result.message);
});

export const resolveResult = asyncHandler(async (req: Request, res: Response) => {
  const result = await PromotionAfterService.resolve(tenantOf(req), actorOf(req), idOf(req), req.params.studentId as string, body<ResolveResultInput>(req));
  return sendOk(res, result.pending, result.message);
});

export const undoStay = asyncHandler(async (req: Request, res: Response) => {
  const result = await PromotionAfterService.undoStay(tenantOf(req), idOf(req), req.params.studentId as string);
  return sendOk(res, result.pending, result.message);
});

export const promoteWaiting = asyncHandler(async (req: Request, res: Response) => {
  const result = await PromotionAfterService.promoteWaiting(tenantOf(req), actorOf(req), body<PromoteWaitingInput>(req));
  return sendOk(res, result.pending, result.message);
});

export const getMoved = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PromotionAfterService.moved(tenantOf(req))));

export const bringBack = asyncHandler(async (req: Request, res: Response) => {
  const result = await PromotionAfterService.bringBack(tenantOf(req), actorOf(req), body<BringBackInput>(req));
  return sendOk(res, result.pending, result.message);
});

export const giveRollNumbers = asyncHandler(async (req: Request, res: Response) => {
  const result = await RollNumberService.give(tenantOf(req), body<GiveRollNumbersInput>(req));
  const who = result.updated === 1 ? "1 student" : `${result.updated} students`;
  return sendOk(res, result, result.updated === 0 ? "Every student already has a roll number" : `Roll numbers given to ${who} in ${result.classes === 1 ? "1 class" : `${result.classes} classes`}`);
});

// ---- The lists of the years before ------------------------------------------------------------------------------------------------------

export const pastPromotions = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PromotionPastService.list(tenantOf(req))));

export const viewPromotion = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PromotionPastService.view(tenantOf(req), idOf(req))));

export const exportPromotion = asyncHandler(async (req: Request, res: Response) => sendFile(res, await PromotionPastService.sheet(tenantOf(req), idOf(req))));

export const restorePromotion = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await inTurn(req, () => PromotionService.restore(tenantOf(req), idOf(req))), "The list is open again, just as you left it");
});

export const submitPromotion = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await inTurn(req, () => PromotionService.submit(tenantOf(req), actorOf(req), idOf(req), body<SubmitPromotionInput>(req).version)), "Sent to the school admin for approval");
});

export const takeBackPromotion = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await inTurn(req, () => PromotionService.takeBack(tenantOf(req), idOf(req))), "The list is back with you. Send it again when it's ready");
});

export const rejectPromotion = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await inTurn(req, () => PromotionService.reject(tenantOf(req), actorOf(req), idOf(req), body<RejectPromotionInput>(req).note)), "Sent back");
});

export const approvePromotion = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await inTurn(req, () => PromotionService.approve(tenantOf(req), actorOf(req), idOf(req), body<ApprovePromotionInput>(req))), "Approved. Students will move up when the next year starts");
});

export const reopenPromotion = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await inTurn(req, () => PromotionService.reopen(tenantOf(req), idOf(req))), "You can edit the list now. Promote it again when it's ready");
});

export const cancelPromotion = asyncHandler(async (req: Request, res: Response) => {
  const mayApprove = await isAdminOrGranted(req.user!, "promotion.approve");
  return sendOk(res, await inTurn(req, () => PromotionService.cancel(tenantOf(req), idOf(req), mayApprove)), "Promotion list cancelled");
});

export const listInactive = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await StudentStatusService.list(tenantOf(req), req.validatedQuery as ListInactiveQuery));
});

export const reactivateStudents = asyncHandler(async (req: Request, res: Response) => {
  const { ids, placement, relations, rollNumbers } = body<ReactivateStudentsInput>(req);
  const result = await StudentStatusService.reactivate(tenantOf(req), actorOf(req), ids, placement, relations, rollNumbers);
  return sendOk(res, result, result.reactivated === 1 ? "1 student is active again" : `${result.reactivated} students are active again`);
});

export const lookupGuardian = asyncHandler(async (req: Request, res: Response) => {
  const { mobile } = body<LookupGuardianInput>(req);
  return sendOk(res, { guardian: await GuardianService.lookup(tenantOf(req), mobile) });
});

/** "Is this form number another student's?" while it is typed: whose it is, or nothing. */
export const checkFormNumber = asyncHandler(async (req: Request, res: Response) => {
  const { number, studentId } = body<FormNumberCheckInput>(req);
  return sendOk(res, { taken: await StudentService.formNumberHolder(tenantOf(req), number, studentId) });
});

/** The sample spreadsheet for a bulk import, made for this school (its classes in the Class dropdown). */
export const importTemplate = asyncHandler(async (req: Request, res: Response) => {
  return sendFile(res, await SpreadsheetService.template(tenantOf(req)));
});

/** This year's students (or those the list's filters show) as a spreadsheet. */
export const exportStudents = asyncHandler(async (req: Request, res: Response) => {
  return sendFile(res, await SpreadsheetService.export(tenantOf(req), req.validatedQuery as ExportStudentsQuery));
});

/** An uploaded students file read into column titles and rows of text, for the screen to match the columns. Nothing is saved. */
export const readImportFile = asyncHandler(async (req: Request, res: Response) => {
  tenantOf(req);
  if (!req.file) {
    throw ApiError.badRequest("Choose a file to upload.", "IMPORT_FILE_MISSING", [{ path: "file", message: "Choose a file to upload" }]);
  }
  return sendOk(res, await readStudentSheet(req.file.originalname, req.file.buffer));
});

/** A part of a bulk import: checked (`dryRun`) or admitted, row by row. */
export const importStudents = asyncHandler(async (req: Request, res: Response) => {
  const result = await ImportService.run(tenantOf(req), body<ImportStudentsInput>(req));
  return sendOk(res, result, result.dryRun ? `${result.ok} of ${result.results.length} rows can be admitted` : `${result.ok} admitted`);
});

/** Which rows of a file are students the school already has (the preview of a bulk upload). Nothing is saved. */
export const matchImportRows = asyncHandler(async (req: Request, res: Response) => {
  const result = await ImportMatchService.run(tenantOf(req), body<MatchImportInput>(req));
  return sendOk(res, result, `${result.matches.length} of the rows meet a student already in your school`);
});

/**
 * Validates the body with a schema made for this school's needs (its settings: which details the admission form needs, and its own
 * fields). One read of the settings, then the same validation as every route (400 with a message per box).
 * `classFrom` says where the class is, because the previous school is needed only from Class 1 to 12 (`needsForClass`): "body" is the
 * class the admission goes into, "student" the class the student is in now; without it the previous school is not held to the school's
 * needs (a guardian's change has none).
 */
export const validateForSchool = (schemaFor: (needs: SchoolNeeds) => ZodTypeAny, classFrom?: "body" | "student") =>
  asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const school = tenantOf(req);
    const needs = await StudentSettingsService.needs(school);
    const className =
      classFrom === "body"
        ? await classNameOf(school, (req.body as { classId?: unknown } | undefined)?.classId)
        : classFrom === "student"
          ? await currentClassNameOf(school, idOf(req))
          : null;
    validate(schemaFor(needsForClass(needs, className)))(req, res, next);
  });

/** How this school keeps its students' records: what the admission form needs, and the export's columns. */
export const getSettings = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await StudentSettingsService.get(tenantOf(req)));
});

export const updateSettings = asyncHandler(async (req: Request, res: Response) => {
  const settings = await StudentSettingsService.update(tenantOf(req), req.user?.userId ?? null, body<UpdateStudentSettingsInput>(req));
  return sendOk(res, settings, "Saved");
});

/** The first students of the export (every column's value) and how many there are, for the Export screen's preview. */
export const exportPreview = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await SpreadsheetService.rows(tenantOf(req), req.validatedQuery as ExportStudentsQuery, EXPORT_PREVIEW_ROWS));
});

export const addStudentGuardian = asyncHandler(async (req: Request, res: Response) => {
  return sendCreated(res, await GuardianService.addToStudent(tenantOf(req), idOf(req), body<AddGuardianInput>(req)), "Parent added");
});

export const setPrimaryGuardian = asyncHandler(async (req: Request, res: Response) => {
  const { guardianId } = body<{ guardianId: string }>(req);
  return sendOk(res, await GuardianService.makePrimary(tenantOf(req), idOf(req), guardianId), "Primary contact changed");
});

export const updateGuardian = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await GuardianService.update(tenantOf(req), idOf(req), body<UpdateGuardianInput>(req)), "Guardian updated");
});

export const getDocumentList = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await StudentFileService.list(tenantOf(req)));
});

export const saveDocumentList = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await StudentFileService.saveList(tenantOf(req), req.user?.userId ?? null, body<DocumentListInput>(req)), "Saved");
});

/** How complete a student's record is: their documents and the details of their record. */
export const getStudentProfile = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await StudentFileService.profile(tenantOf(req), idOf(req), req.user?.userId));
});

/** A side given is locked: replacing it or deleting it takes the school admin, or a request the admin accepted (docs/requests.md). */
export const saveStudentFile = asyncHandler(async (req: Request, res: Response) => {
  const caller = { userId: req.user!.userId, role: req.user!.role };
  return sendOk(res, await StudentFileService.save(tenantOf(req), caller, idOf(req), String(req.params.key), req.file?.buffer, sideOf(req)), "Uploaded");
});

export const getStudentFile = asyncHandler(async (req: Request, res: Response) => {
  return sendFile(res, await StudentFileService.file(tenantOf(req), idOf(req), String(req.params.key), sideOf(req)));
});

export const removeStudentFile = asyncHandler(async (req: Request, res: Response) => {
  const caller = { userId: req.user!.userId, role: req.user!.role };
  return sendOk(res, await StudentFileService.remove(tenantOf(req), caller, idOf(req), String(req.params.key), sideOf(req)), "Removed");
});

/** The open bus routes with their stops, to give a new student a bus (transport/services/rider.service.ts). */
export const getBusChoices = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, { items: await RiderService.choices(new Types.ObjectId(tenantOf(req))) });
});

/** The school's teachers and staff, to say a student is the child or relative of one of them (services/staffWard.ts). */
export const getStaffChoices = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, { items: await staffChoices(new Types.ObjectId(tenantOf(req))) });
});
