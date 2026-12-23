import { Router } from "express";
import { requireAuth, requireRole } from "../../../../middleware/auth";
import { requirePermission } from "../../../../middleware/permission";
import { yearView } from "../../../../middleware/yearView";
import { validate } from "../../../../middleware/validate";
import { assignAllotmentTeacher, createSubject, getAllotments, getChoices, listSubjects, saveChoices, quickAddSubjects, saveAllotments, saveUnitTeachers, subjectExists, subjectsByClass, updateSubject } from "../../controllers/subjects.controller";
import { CHOICE_ROLES, SUBJECT_READERS, SUBJECT_WRITERS } from "../../constants";
import {
  assignTeacherSchema,
  saveUnitTeachersSchema,
  createSubjectSchema,
  idParamSchema,
  listSubjectsQuerySchema,
  quickAddSchema,
  saveAllotmentsSchema,
  saveChoicesSchema,
  unitQuerySchema,
  updateSubjectSchema,
} from "../../schemas/subjects.schemas";

const router = Router();

// Strict auth: the school must be approved.
// yearView: a school admin may look at a past year (X-Academic-Year); reads answer for it, changes are refused.
router.use(requireAuth, yearView);

// The list of subjects is also what Add and Change staff offer a staff member who teaches.
router.get("/", requirePermission("timetable.view", "timetable.edit", "classwork.view", "exams.view", "exams.manage", "teachers.view", "staff.add", "staff.edit"), validate(listSubjectsQuerySchema, "query"), listSubjects);
// Every class with the subjects it studies, for the Subjects page (read only).
router.get("/by-class", requirePermission("timetable.view", "timetable.edit", "classwork.view", "exams.view", "exams.manage", "teachers.view"), subjectsByClass);
// What one class (or section) studies: the subjects, the periods a week and the teacher of each.
router.get("/allotments", requirePermission("timetable.view", "timetable.edit", "classwork.view", "exams.view", "exams.manage", "teachers.view"), validate(unitQuerySchema, "query"), getAllotments);

// Who takes which subject of a class. The school, whoever may change students and the class's own teacher: the service says which of these.
router.get("/choices", requireRole(...CHOICE_ROLES), validate(unitQuerySchema, "query"), getChoices);
router.put("/choices", requireRole(...CHOICE_ROLES), validate(saveChoicesSchema), saveChoices);

// Changing subjects and who teaches them: the timetable's and the teachers' pages.
router.use(requirePermission("timetable.edit", "teachers.add", "teachers.edit", "classes.manage"));
router.put("/allotments", validate(saveAllotmentsSchema), saveAllotments);
// One subject's teacher, the rest of the list as it is (a teacher's page and a class's page give classes this way).
router.put("/allotments/teacher", validate(assignTeacherSchema), assignAllotmentTeacher);
// The class teacher and every subject's main and backup teachers of one class, together (its page's Save): all or nothing.
router.put("/allotments/teachers", validate(saveUnitTeachersSchema), saveUnitTeachers);
router.post("/", validate(createSubjectSchema), createSubject);
// Fixed paths before "/:id".
router.post("/quick-add", validate(quickAddSchema), quickAddSubjects);
router.patch("/:id", validate(idParamSchema, "params"), subjectExists, validate(updateSubjectSchema), updateSubject);

export default router;
