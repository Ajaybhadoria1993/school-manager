import { Router } from "express";
import { documentFile } from "../../../../middleware/uploadDocument";
import { requireAuth, requireRole } from "../../../../middleware/auth";
import { requireAdminOrGranted, requirePermission, requireSchoolPermission } from "../../../../middleware/permission";
import { importFile } from "../../../../middleware/uploadSheet";
import { validate } from "../../../../middleware/validate";
import { yearView } from "../../../../middleware/yearView";
import { STUDENT_READERS, STUDENT_TAG_READERS, STUDENT_WRITERS } from "../../constants";
import {
  admitStudent,
  approvePromotion,
  getDocumentList,
  getBusChoices,
  getStaffChoices,
  saveDocumentList,
  getStudentProfile,
  saveStudentFile,
  getStudentFile,
  removeStudentFile,
  cancelPromotion,
  capacity,
  rollCheck,
  checkResults,
  shareSections,
  getPendingResults,
  lateResults,
  resolveResult,
  promoteWaiting,
  getMoved,
  bringBack,
  giveRollNumbers,
  pastPromotions,
  viewPromotion,
  exportPromotion,
  restorePromotion,
  takeBackPromotion,
  classOverview,
  deactivateStudents,
  exportPreview,
  exportStudents,
  getPromotion,
  getSettings,
  getLeaving,
  getStudent,
  guardianExists,
  importStudents,
  matchImportRows,
  importTemplate,
  listStudents,
  listStudentTags,
  lookupGuardian,
  checkFormNumber,
  moveStudent,
  listInactive,
  reactivateStudents,
  readImportFile,
  rejectPromotion,
  reopenPromotion,
  startPromotion,
  studentExists,
  submitPromotion,
  undoStay,
  transferOutStudent,
  addStudentGuardian,
  updateGuardian,
  setPrimaryGuardian,
  updatePromotion,
  updateSettings,
  updateStudent,
  validateForSchool,
} from "../../controllers/students.controller";
import {
  admitSchemaFor,
  approvePromotionSchema,
  bringBackSchema,
  checkResultsSchema,
  giveRollNumbersSchema,
  lateResultsSchema,
  pendingResultParamSchema,
  promoteWaitingSchema,
  resolveResultSchema,
  shareSectionsSchema,
  submitPromotionSchema,
  classOverviewQuerySchema,
  rollCheckQuerySchema,
  deactivateStudentsSchema,
  exportStudentsQuerySchema,
  idParamSchema,
  importStudentsSchema,
  leavingQuerySchema,
  matchImportSchema,
  listStudentsQuerySchema,
  listInactiveQuerySchema,
  lookupGuardianSchema,
  formNumberCheckSchema,
  moveStudentSchema,
  documentKeyParamSchema,
  fileSideQuerySchema,
  documentListSchema,
  promotionQuerySchema,
  reactivateStudentsSchema,
  rejectPromotionSchema,
  startPromotionSchema,
  transferOutSchema,
  updateGuardianSchemaFor,
  addGuardianSchema,
  primaryGuardianSchema,
  updatePromotionSchema,
  updateSchemaFor,
  updateStudentSettingsSchema,
} from "../../schemas/students.schemas";

const router = Router();

// Strict auth: the school must be approved. The platform owner has no school, so none of this is for them.
// yearView: a school admin may look at a past year (X-Academic-Year); reads answer for it, changes are refused.
router.use(requireAuth, yearView);

// Who may do what follows the school's Permissions (docs/permissions.md): the school admin and the principal everything, anyone else by the
// kind of person they are. `writers` is what only the people who run the school do (the school's settings, the promotion).
const readers = requirePermission("students.view");
const adders = requirePermission("students.add");
const editors = requirePermission("students.edit");
const leavers = requirePermission("students.status");
// The Export page (the school's fields and Excel layout, with its preview and download) is for whoever may export or choose the fields.
const exporters = requirePermission("students.export", "students.settings");
const settingsMakers = requirePermission("students.settings");
const promoters = requirePermission("promotion.manage");
// The school admin, and whoever the school admin gave it on the Permissions page (2026-12-22, the owner: "school admin hi top"). The principal prepares and sends the list but
// does not approve it unless this is changed; before 2026-12-22 full access let the principal approve too.
const approvers = requireAdminOrGranted("promotion.approve");

// Fixed paths before "/:id".
router.get("/", readers, validate(listStudentsQuerySchema, "query"), listStudents);
// Which students have an RTE seat or a BPL family, by id only: the tag beside a name on every screen (2027-01-01).
router.get("/tags", requireRole(...STUDENT_TAG_READERS), listStudentTags);
// Seat counts only (no student is named): See classes needs them too.
router.get("/capacity", requirePermission("students.view", "classes.view"), capacity);
// Who has a roll number (the form asks while it is typed): names the students, so the readers of students only.
router.get("/roll-check", requirePermission("students.add", "students.edit"), validate(rollCheckQuerySchema, "query"), rollCheck);
// The classes at a glance (students, sections, seats), filtered by the server: a department, one class, part of a class name.
router.get("/class-overview", requireSchoolPermission("students.view", "attendance.view", "classes.view"), validate(classOverviewQuerySchema, "query"), classOverview);
// The students as a spreadsheet (with the list's filters).
router.get("/export", exporters, validate(exportStudentsQuerySchema, "query"), exportStudents);
router.get("/export/preview", exporters, validate(exportStudentsQuerySchema, "query"), exportPreview);
// How this school keeps its students' records: what the admission form needs, and the export's columns and headings.
router.get("/settings", readers, getSettings);
router.put("/settings", settingsMakers, validate(updateStudentSettingsSchema), updateSettings);
// The admission documents the school asks for (switched on or off, and its own).
router.get("/document-list", readers, getDocumentList);
// Teachers and staff, to name a student as the child or relative of one (Add student, Edit).
router.get("/staff-choices", requirePermission("students.add", "students.edit"), getStaffChoices);
router.get("/bus-choices", requirePermission("students.add", "students.edit"), getBusChoices);
router.put("/document-list", settingsMakers, validate(documentListSchema), saveDocumentList);
// Active and inactive students: a student who leaves is made inactive (never deleted) and is active again with one click.
router.post("/deactivate", leavers, validate(deactivateStudentsSchema), deactivateStudents);
router.get("/inactive", leavers, validate(listInactiveQuerySchema, "query"), listInactive);
router.post("/reactivate", leavers, validate(reactivateStudentsSchema), reactivateStudents);
// Promotion to the next academic year: a list that whoever admits prepares and sends, and only the school admin approves.
router.get("/promotions", promoters, validate(promotionQuerySchema, "query"), getPromotion);
router.post("/promotions", promoters, validate(startPromotionSchema), startPromotion);
// Once the new year runs (2026-12-04): the students who still wait, reading last year's result for them, and entering it (it moves them up
// when they passed, so it is the school admin's like the approval). Fixed paths before "/promotions/:id".
router.get("/promotions/pending", promoters, getPendingResults);
router.post("/promotions/pending/results", promoters, validate(lateResultsSchema), lateResults);
router.post("/promotions/pending/promote", approvers, validate(promoteWaitingSchema), promoteWaiting);
router.post("/promotions/:id/pending/:studentId", approvers, validate(pendingResultParamSchema, "params"), validate(resolveResultSchema), resolveResult);
// Stay pressed by mistake: the student waits again.
router.post("/promotions/:id/pending/:studentId/undo", approvers, validate(pendingResultParamSchema, "params"), undoStay);
// Promoted by mistake (2026-12-29): who went up, and bringing one or a class of them back.
router.get("/promotions/moved", promoters, getMoved);
router.post("/promotions/moved/undo", approvers, validate(bringBackSchema), bringBack);
// The lists of the years before: to look at, to download, and a cancelled one to open again.
router.get("/promotions/history", promoters, pastPromotions);
router.get("/promotions/:id", promoters, validate(idParamSchema, "params"), viewPromotion);
router.get("/promotions/:id/export", promoters, validate(idParamSchema, "params"), exportPromotion);
router.post("/promotions/:id/restore", promoters, validate(idParamSchema, "params"), restorePromotion);
// The draft: what happens to each student, their results from an exam, and the sections of a class.
router.patch("/promotions/:id", promoters, validate(idParamSchema, "params"), validate(updatePromotionSchema), updatePromotion);
router.post("/promotions/:id/results", promoters, validate(idParamSchema, "params"), validate(checkResultsSchema), checkResults);
router.post("/promotions/:id/sections", promoters, validate(idParamSchema, "params"), validate(shareSectionsSchema), shareSections);
router.post("/promotions/:id/submit", promoters, validate(idParamSchema, "params"), validate(submitPromotionSchema), submitPromotion);
// Sent too early: whoever prepares the list takes it back before it is approved.
router.post("/promotions/:id/take-back", promoters, validate(idParamSchema, "params"), takeBackPromotion);
router.post("/promotions/:id/reject", approvers, validate(idParamSchema, "params"), validate(rejectPromotionSchema), rejectPromotion);
router.post("/promotions/:id/approve", approvers, validate(idParamSchema, "params"), validate(approvePromotionSchema), approvePromotion);
// An approved list is opened to be changed, until the next year is on.
router.post("/promotions/:id/reopen", approvers, validate(idParamSchema, "params"), reopenPromotion);
router.post("/promotions/:id/cancel", promoters, validate(idParamSchema, "params"), cancelPromotion);
// A new year starts without roll numbers: given to the whole school, or a class, in one go.
router.post("/roll-numbers", editors, validate(giveRollNumbersSchema), giveRollNumbers);
// Bringing many students in at once: the sample file, reading an uploaded file, then checking and admitting its rows in parts.
router.get("/import/template", adders, importTemplate);
router.post("/import/read", adders, importFile, readImportFile);
router.post("/import", adders, validate(importStudentsSchema), importStudents);
router.post("/import/match", adders, validate(matchImportSchema), matchImportRows);
// A POST, so a mobile number never appears in an address (or in a log of addresses).
router.post("/form-number-check", requirePermission("students.add", "students.edit"), validate(formNumberCheckSchema), checkFormNumber);
router.post("/guardians/lookup", requirePermission("students.add", "students.edit"), validate(lookupGuardianSchema), lookupGuardian);
router.patch("/guardians/:id", editors, validate(idParamSchema, "params"), guardianExists, validateForSchool(updateGuardianSchemaFor), updateGuardian);

// An admission and a change are held to what this school needs (its settings); the previous school by the class (Class 1 to 12 only).
router.post("/", adders, validateForSchool(admitSchemaFor, "body"), admitStudent);
router.get("/:id", readers, validate(idParamSchema, "params"), getStudent);
router.patch("/:id", editors, validate(idParamSchema, "params"), studentExists, validateForSchool(updateSchemaFor, "student"), updateStudent);
// The fees of a student who is leaving: the months they can be charged and the sum (asked before they are made inactive or transferred).
router.get("/:id/leaving", leavers, validate(idParamSchema, "params"), studentExists, validate(leavingQuerySchema, "query"), getLeaving);
// A student's documents and how complete their record is. One file a document; PDF or picture, up to 2 MB.
router.get("/:id/profile", readers, validate(idParamSchema, "params"), getStudentProfile);
// A first paper is part of adding a student (students.add, 2026-12-07: the reception takes the papers); replacing one takes students.edit.
const side = validate(fileSideQuerySchema, "query");
router.put("/:id/files/:key", requirePermission("students.add", "students.edit"), validate(documentKeyParamSchema, "params"), side, studentExists, documentFile, saveStudentFile);
router.get("/:id/files/:key", readers, validate(documentKeyParamSchema, "params"), side, getStudentFile);
// Whoever gives the papers also takes one off (2026-12-30, the owner: the reception removes too): their own for 15 minutes, then with an accepted request.
router.delete("/:id/files/:key", requirePermission("students.add", "students.edit"), validate(documentKeyParamSchema, "params"), side, studentExists, removeStudentFile);
// Leaving for another school: inactive, with the transfer certificate kept (nothing is deleted).
router.post("/:id/transfer-out", leavers, validate(idParamSchema, "params"), studentExists, validate(transferOutSchema), transferOutStudent);
router.patch("/:id/primary-guardian", editors, validate(idParamSchema, "params"), studentExists, validate(primaryGuardianSchema), setPrimaryGuardian);
router.post("/:id/guardians", editors, validate(idParamSchema, "params"), studentExists, validate(addGuardianSchema), addStudentGuardian);
router.patch("/:id/enrolment", editors, validate(idParamSchema, "params"), studentExists, validate(moveStudentSchema), moveStudent);

export default router;
