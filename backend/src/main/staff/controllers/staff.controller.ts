import { TeacherMediumService } from "../services/teacherMedium.service";
import { StaffMediumService } from "../services/staffMedium.service";
import { addToSides, sidesChosen } from "../services/sidesChosen";
import { NextFunction, Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendCreated, sendFile, sendOk } from "../../../utils/response";
import { readSheet } from "../../students/services/sheetReader";
import { MAX_TEACHER_EXPORT_PREVIEW_ROWS, MAX_TEACHER_IMPORT_ROWS, STAFF_WRITERS } from "../constants";
import { LoginResetService } from "../services/loginReset.service";
import type { CreateStaffMemberInput, CreateTeacherInput, GiveLoginInput, ImportTeachersInput, ListStaffMembersQuery, UpdateStaffMemberInput, UpdateTeacherSettingsInput, UpdateStaffSettingsInput, ListTeachersQuery, ResetLoginInput, SetClassTeacherInput, SetHelperTeacherInput, UpdateTeacherInput } from "../schemas/staff.schemas";
import { ClassTeacherService } from "../services/classTeacher.service";
import { StaffMemberService } from "../services/staffMember.service";
import { Leaders } from "../services/leaders.service";
import { LeaveSides } from "../services/leaveSides.service";
import { TeacherExportService } from "../services/teacherExport.service";
import { TeacherImportService } from "../services/teacherImport.service";
import { TeacherService } from "../services/teacher.service";
import { StaffSettingsService } from "../services/staffSettings.service";
import { TeacherSettingsService } from "../services/teacherSettings.service";
import { TeacherSheetService } from "../services/teacherSheet.service";

/** The caller's own school, taken from the signed-in user, never from the request. */
function tenantOf(req: Request): string {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.tenantId;
}

const idOf = (req: Request) => (req.validatedParams as { id: string }).id;
const body = <T>(req: Request) => req.validatedBody as T;

/** 404 before 400: the teacher must be this school's before its body is read. */
export const teacherExists = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  if (!(await TeacherService.exists(tenantOf(req), idOf(req)))) throw ApiError.notFound("Teacher not found", "TEACHER_NOT_FOUND");
  next();
});

/** Before anything of a teacher is changed from the Teacher page: someone who runs the school is changed from above alone. */
export const teacherFromAbove = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  // The route's own id: the document routes have no params schema. The check before this one has answered 404 for anything that is not a teacher.
  await TeacherService.assertMayChange(req.user, tenantOf(req), req.params.id);
  next();
});

export const listTeachers = asyncHandler(async (req: Request, res: Response) => {
  // A teacher looking at the list sees their colleagues' names and what they take, not their birthdays or logins, and (2026-12-11) not
  // their mobile or email: only their own.
  const colleague = !(STAFF_WRITERS as readonly string[]).includes(req.user?.role ?? "");
  const ownOnly = req.user?.role === "teacher" ? req.user.userId : undefined;
  return sendOk(res, await TeacherService.list(tenantOf(req), req.validatedQuery as ListTeachersQuery, colleague, ownOnly));
});

export const getTeacherSummary = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await TeacherService.summary(tenantOf(req)));
});

export const getMyTeacher = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw ApiError.unauthorized("Authentication required");
  return sendOk(res, await TeacherService.mine(tenantOf(req), req.user.userId));
});

export const getTeacher = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await TeacherService.get(tenantOf(req), idOf(req)));
});

export const createTeacher = asyncHandler(async (req: Request, res: Response) => {
  const tenantId = tenantOf(req);
  const input = body<CreateTeacherInput>(req);
  const sides = await sidesChosen(tenantId, req.user!.role, input.mediumIds);
  const made = await TeacherService.create(tenantId, input);
  const notAdded = await addToSides(sides, (sideId) => TeacherMediumService.add(tenantId, made.id, sideId));
  return sendCreated(res, { ...made, ...(notAdded.length > 0 ? { notAdded } : {}) }, "Teacher added");
});

export const updateTeacher = asyncHandler(async (req: Request, res: Response) => {
  const { alsoLeave, ...input } = body<UpdateTeacherInput>(req);
  if (alsoLeave?.length) await LeaveSides.apply(await LeaveSides.plan(tenantOf(req), "teacher", idOf(req), alsoLeave, req.user!));
  return sendOk(res, await TeacherService.update(tenantOf(req), idOf(req), input, req.user), "Teacher saved");
});

export const getTeacherClasses = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await TeacherService.classes(tenantOf(req), idOf(req)));
});

export const setHelperTeacher = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await ClassTeacherService.setHelper(tenantOf(req), body<SetHelperTeacherInput>(req)), "Helper teacher saved");
});

export const setClassTeacher = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await ClassTeacherService.set(tenantOf(req), body<SetClassTeacherInput>(req), req.user!.userId), "Class teacher saved");
});


/** The other boards / branches a person works on: asked when they leave, and before an experience letter. */
export const teacherWorksAlso = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await LeaveSides.list(tenantOf(req), "teacher", idOf(req), req.user!));
});

export const staffWorksAlso = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await LeaveSides.list(tenantOf(req), "staff", idOf(req), req.user!));
});

export const listTeacherMediums = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await TeacherMediumService.list(tenantOf(req), idOf(req)));
});

export const addTeacherToMedium = asyncHandler(async (req: Request, res: Response) => {
  return sendCreated(res, await TeacherMediumService.add(tenantOf(req), idOf(req), body<{ mediumId: string }>(req).mediumId), "Added");
});

/** Give login access: a login (the teacher's email) with an invitation, or the invitation again, or a link to choose a new password. */
export const giveTeacherLogin = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await TeacherService.giveLogin(tenantOf(req), idOf(req), body<GiveLoginInput>(req)), "Invitation sent");
});

/** Reset login: the password is taken back and an invitation goes to the email given. */
export const resetTeacherLogin = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await LoginResetService.teacher(tenantOf(req), idOf(req), body<ResetLoginInput>(req), req.user), "Invitation sent");
});

/** The sample spreadsheet for a bulk upload of teachers, made for this school (its subjects listed). */
export const teachersTemplate = asyncHandler(async (req: Request, res: Response) => {
  return sendFile(res, await TeacherSheetService.template(tenantOf(req)));
});

/** An uploaded teachers file read into column titles and rows of text, for the screen to match the columns. Nothing is saved. */
export const readTeachersFile = asyncHandler(async (req: Request, res: Response) => {
  tenantOf(req);
  if (!req.file) {
    throw ApiError.badRequest("Choose a file to upload.", "IMPORT_FILE_MISSING", [{ path: "file", message: "Choose a file to upload" }]);
  }
  return sendOk(res, await readSheet(req.file.originalname, req.file.buffer, { noun: "teachers", titleExamples: "Name, Mobile, Gender", maxRows: MAX_TEACHER_IMPORT_ROWS }));
});

/** A part of a bulk upload: each row is made as a teacher (with no login), or refused with its reasons. */
export const importTeachers = asyncHandler(async (req: Request, res: Response) => {
  const result = await TeacherImportService.run(tenantOf(req), body<ImportTeachersInput>(req));
  return sendOk(res, result, result.ok === 1 ? "1 teacher added" : `${result.ok} teachers added`);
});

/** The teachers the list shows (its tab, search and filters) as an Excel file; for the people who run the school only. */
export const exportTeachers = asyncHandler(async (req: Request, res: Response) => {
  return sendFile(res, await TeacherExportService.export(tenantOf(req), req.validatedQuery as ListTeachersQuery));
});

/** The first teachers of the export (every column's value) and how many there are, for the Export screen's preview; one sample row for a school with none. */
export const exportTeachersPreview = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await TeacherExportService.rows(tenantOf(req), req.validatedQuery as ListTeachersQuery, MAX_TEACHER_EXPORT_PREVIEW_ROWS));
});

/** How the school keeps its teachers' details: what Add teacher needs, its own fields, the Excel's columns. */
export const getTeacherSettings = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await TeacherSettingsService.get(tenantOf(req)));
});

export const updateTeacherSettings = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await TeacherSettingsService.update(tenantOf(req), req.user?.userId ?? null, body<UpdateTeacherSettingsInput>(req)), "Fields saved");
});

/** How the school keeps its staff's details: what Add staff needs, and its own fields. */
export const getStaffSettings = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await StaffSettingsService.get(tenantOf(req)));
});

export const updateStaffSettings = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await StaffSettingsService.update(tenantOf(req), req.user?.userId ?? null, body<UpdateStaffSettingsInput>(req)), "Fields saved");
});

// ---- Staff members: the people who work for the school without teaching -------------------------------------------------------------

/** 404 before 400: the staff member must be this school's before its body is read. */
export const staffMemberExists = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  if (!(await StaffMemberService.exists(tenantOf(req), idOf(req)))) throw ApiError.notFound("Staff member not found", "STAFF_NOT_FOUND");
  next();
});

export const listStaffMembers = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await StaffMemberService.list(tenantOf(req), req.validatedQuery as ListStaffMembersQuery));
});

/** What the person signed in may add of the people who run the school, and the boxes they may give. */
export const getLeaderOptions = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await Leaders.options(req.user!));
});

export const getStaffMember = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await StaffMemberService.get(tenantOf(req), idOf(req)));
});

export const createStaffMember = asyncHandler(async (req: Request, res: Response) => {
  const tenantId = tenantOf(req);
  const input = body<CreateStaffMemberInput>(req);
  const sides = await sidesChosen(tenantId, req.user!.role, input.mediumIds);
  const made = await StaffMemberService.create(tenantId, input, req.user?.userId ?? null, req.user);
  const notAdded = await addToSides(sides, (sideId) => StaffMediumService.add(tenantId, made.id, sideId));
  return sendCreated(res, { ...made, ...(notAdded.length > 0 ? { notAdded } : {}) }, "Staff member added");
});

export const updateStaffMember = asyncHandler(async (req: Request, res: Response) => {
  const { alsoLeave, ...input } = body<UpdateStaffMemberInput>(req);
  if (alsoLeave?.length) await LeaveSides.apply(await LeaveSides.plan(tenantOf(req), "staff", idOf(req), alsoLeave, req.user!));
  return sendOk(res, await StaffMemberService.update(tenantOf(req), idOf(req), input, req.user), "Staff member saved");
});

/** Give login access to a staff member (as for a teacher). */
export const giveStaffLogin = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await StaffMemberService.giveLogin(tenantOf(req), idOf(req), body<GiveLoginInput>(req), req.user), "Invitation sent");
});

/** Reset login of a staff member (as for a teacher). */
export const resetStaffLogin = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await LoginResetService.staff(tenantOf(req), idOf(req), body<ResetLoginInput>(req), req.user), "Invitation sent");
});

/** Takes away a person who has no login. */
export const removeStaffMember = asyncHandler(async (req: Request, res: Response) => {
  await StaffMemberService.remove(tenantOf(req), idOf(req), req.user);
  return sendOk(res, {}, "Staff member removed");
});

export const listStaffMediums = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await StaffMediumService.list(tenantOf(req), idOf(req)));
});

export const addStaffToMedium = asyncHandler(async (req: Request, res: Response) => {
  return sendCreated(res, await StaffMediumService.add(tenantOf(req), idOf(req), body<{ mediumId: string }>(req).mediumId), "Added");
});
