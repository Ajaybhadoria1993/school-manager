import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { RUNNER_ROLES, sameUnit, worksOnAllClasses } from "../../classroom/services/access";
import { childrenOf } from "../../classroom/services/children";
import type { Caller } from "../../classroom/services/leave.service";
import { myClassesOf } from "../../classroom/services/myClass.service";
import { ExamMark } from "../../exams/models/ExamMark";
import { ExamPaper } from "../../exams/models/ExamPaper";
import { LIVE, inactiveExamIds } from "../../exams/services/live";
import { shortDay } from "../../exams/services/text";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { resolveUnit, shownName, type Unit } from "../../timetable/services/unit";
import { overlaps } from "../../timetable/time";
import { Allotment } from "../models/Allotment";
import { Subject } from "../models/Subject";
import { SubjectChoice } from "../models/SubjectChoice";
import type { SaveChoicesInput } from "../schemas/subjects.schemas";
import { pendingChoices, takesSubject, type Choice, type UnitSubjects } from "./choices";

export interface ChoicesDto {
  classId: string;
  sectionId: string | null;
  label: string;
  /** The caller may change the choices (the school, whoever may change students, the class teacher). */
  canWrite: boolean;
  /** What the unit studies, in its list's order; `group`: the choice it is one of. */
  subjects: { id: string; name: string; group: string | null }[];
  students: {
    id: string;
    name: string;
    admissionNumber: string;
    rollNumber: number | null;
    /** The subjects the child takes now. */
    takes: string[];
    /** What was said about them: chosen of a choice, and not taken. */
    chosen: string[];
    notTaking: string[];
    /** The choices not made yet, by their names. */
    pending: string[];
    /** The subjects with marks of theirs this year: changing those choices keeps the marks. */
    marked: string[];
  }[];
}

/** The posts that set the choices of their class; a helper teacher only reads them. */
const WRITING_POSTS = ["class_teacher", "mother_teacher"];
const NOT_CLASS_TEACHER = () => ApiError.forbidden("Only the school or this class's teacher does this.", "NOT_CLASS_TEACHER");

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(id.toString());
const invalid = (message: string) => ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "students", message }]);

/** Which child takes which subject, class by class (`services/choices.ts` is the rule). */
export class ChoiceService {
  private static async mayAct(tenantId: string, caller: Caller, unit: Unit, want: "read" | "write"): Promise<boolean> {
    if (RUNNER_ROLES.includes(caller.role)) return true;
    const held = (keys: string[]) => keys.some((k) => caller.schoolPermissions?.includes(k));
    const post = caller.role === "teacher" ? ((await myClassesOf(tenantId, caller.userId))?.classes.find((c) => c.post !== null && sameUnit(c, unit))?.post ?? null) : null;
    const writes = held(["students.edit"]) || (post !== null && WRITING_POSTS.includes(post));
    const reads = writes || post !== null || held(["students.view", "exams.view", "exams.manage", "classes.view"]) || (caller.role === "teacher" && worksOnAllClasses(caller, "exams.manage"));
    if (!(want === "read" ? reads : writes)) throw NOT_CLASS_TEACHER();
    return writes;
  }

  /** The unit's list as the rule needs it, and every subject any section of the class studies. */
  private static async studied(school: Types.ObjectId, unit: Unit) {
    const rows = await Allotment.find({ tenantId: school, academicYearId: unit.yearId, classId: asId(unit.classId) }).sort({ position: 1, _id: 1 }).lean();
    const mine = rows.filter((r) => (r.sectionId?.toString() ?? null) === unit.sectionId);
    return {
      mine,
      unit: new Map(mine.map((r) => [r.subjectId.toString(), r.groupKey ?? null])) as UnitSubjects,
      all: new Set(rows.map((r) => r.subjectId.toString())),
    };
  }

  static async get(tenantId: string, caller: Caller, classId: string, sectionId: string | null): Promise<ChoicesDto> {
    const unit = await resolveUnit(tenantId, classId, sectionId);
    const canWrite = await ChoiceService.mayAct(tenantId, caller, unit, "read");
    return ChoiceService.view(tenantId, unit, canWrite);
  }

  private static async view(tenantId: string, unit: Unit, canWrite: boolean): Promise<ChoicesDto> {
    const school = asId(tenantId);
    const [{ mine, unit: list, all }, children] = await Promise.all([ChoiceService.studied(school, unit), childrenOf(tenantId, unit)]);
    const ids = children.map((c) => asId(c.id));
    const [subjects, records, marks, papers] = await Promise.all([
      Subject.find({ tenantId: school, _id: { $in: mine.map((r) => r.subjectId) } }).select("name").lean(),
      SubjectChoice.find({ tenantId: school, academicYearId: unit.yearId, studentId: { $in: ids } }).lean(),
      ExamMark.find({ tenantId: school, academicYearId: unit.yearId, studentId: { $in: ids }, absent: false }).select("studentId paperId").lean(),
      ExamPaper.find({ tenantId: school, academicYearId: unit.yearId, classIds: asId(unit.classId) }).select("subjectId").lean(),
    ]);
    const nameOf = new Map(subjects.map((s) => [s._id.toString(), s.name]));
    const groupName = new Map(mine.flatMap((r) => (r.groupKey && r.group ? [[r.groupKey, r.group] as const] : [])));
    const subjectOf = new Map(papers.map((p) => [p._id.toString(), p.subjectId.toString()]));
    const recordOf = new Map(records.map((r) => [r.studentId.toString(), r]));
    return {
      classId: unit.classId,
      sectionId: unit.sectionId,
      label: await shownName(tenantId, unit),
      canWrite,
      subjects: mine.flatMap((r) => {
        const id = r.subjectId.toString();
        const name = nameOf.get(id);
        return name ? [{ id, name, group: r.group ?? null }] : [];
      }),
      students: children.map((child) => {
        const record = recordOf.get(child.id);
        const choice: Choice = { takes: new Set(record?.takes.map(String) ?? []), notTaking: new Set(record?.notTaking.map(String) ?? []) };
        return {
          ...child,
          takes: [...list.keys()].filter((id) => takesSubject(id, list, all, choice)),
          chosen: [...choice.takes].filter((id) => list.has(id)),
          notTaking: [...choice.notTaking].filter((id) => list.has(id)),
          pending: pendingChoices(list, all, choice).map((key) => groupName.get(key) ?? key),
          marked: [...new Set(marks.filter((m) => m.studentId.toString() === child.id).flatMap((m) => subjectOf.get(m.paperId.toString()) ?? []))],
        };
      }),
    };
  }

  /**
   * Saves what is said about the children sent (the others keep theirs). Only the subjects of this unit's list are replaced: what was said of
   * another section's subjects stays. Refused when it would give a child two coming papers at the same time.
   */
  static async save(tenantId: string, caller: Caller, input: SaveChoicesInput): Promise<ChoicesDto> {
    const unit = await resolveUnit(tenantId, input.classId, input.sectionId ?? null);
    const canWrite = await ChoiceService.mayAct(tenantId, caller, unit, "write");
    const school = asId(tenantId);
    const [{ unit: list, all }, children] = await Promise.all([ChoiceService.studied(school, unit), childrenOf(tenantId, unit)]);
    const nameOfChild = new Map(children.map((c) => [c.id, c.name]));
    // A child named twice counts once, by the last line.
    const sent = [...new Map(input.students.map((s) => [s.studentId, s])).values()];
    if (sent.some((s) => !nameOfChild.has(s.studentId))) throw ApiError.badRequest("A child in this list is not in this class.", "NOT_IN_CLASS");
    for (const s of sent) {
      if ([...s.takes, ...s.notTaking].some((id) => !list.has(id))) throw invalid("Choose a subject this class studies");
      if (s.takes.some((id) => s.notTaking.includes(id))) throw invalid("A subject cannot be both taken and not taken");
    }

    const records = await SubjectChoice.find({ tenantId: school, academicYearId: unit.yearId, studentId: { $in: sent.map((s) => asId(s.studentId)) } }).lean();
    const recordOf = new Map(records.map((r) => [r.studentId.toString(), r]));
    const changes = sent.map((s) => {
      const record = recordOf.get(s.studentId);
      const before: Choice = { takes: new Set(record?.takes.map(String) ?? []), notTaking: new Set(record?.notTaking.map(String) ?? []) };
      const after: Choice = {
        // "Chosen" says something only of a subject that is one of a choice.
        takes: new Set([...[...before.takes].filter((id) => !list.has(id)), ...s.takes.filter((id) => list.get(id))]),
        notTaking: new Set([...[...before.notTaking].filter((id) => !list.has(id)), ...s.notTaking]),
      };
      if (list.size > 0 && ![...list.keys()].some((id) => takesSubject(id, list, all, after))) throw invalid(`${nameOfChild.get(s.studentId)} must take at least one subject`);
      return { studentId: s.studentId, before, after };
    });

    await ChoiceService.refuseClashes(school, unit, list, all, changes, nameOfChild);

    if (changes.length > 0) {
      await SubjectChoice.bulkWrite(
        changes.map(({ studentId, after }) => {
          const filter = { tenantId: school, academicYearId: unit.yearId, studentId: asId(studentId) };
          return after.takes.size === 0 && after.notTaking.size === 0
            ? { deleteOne: { filter } }
            : { updateOne: { filter, update: { $set: { takes: [...after.takes].map(asId), notTaking: [...after.notTaking].map(asId) } }, upsert: true } };
        })
      );
    }
    return ChoiceService.view(tenantId, unit, canWrite);
  }

  /** No child is given two coming papers of the class at one time: Physics and Biology written together are for different children. */
  private static async refuseClashes(
    school: Types.ObjectId,
    unit: Unit,
    list: UnitSubjects,
    all: ReadonlySet<string>,
    changes: { studentId: string; before: Choice; after: Choice }[],
    nameOfChild: Map<string, string>
  ): Promise<void> {
    const coming = await ExamPaper.find({
      ...LIVE,
      tenantId: school,
      academicYearId: unit.yearId,
      classIds: asId(unit.classId),
      examId: { $nin: await inactiveExamIds(school) },
      date: { $gte: new Date(`${todayInIndia()}T00:00:00.000Z`) },
    }).lean();
    const span = (p: (typeof coming)[number]) => ({ start: p.start, end: p.start + p.duration });
    const pairs = coming.flatMap((a, i) => coming.slice(i + 1).flatMap((b) => (a.date.getTime() === b.date.getTime() && overlaps(span(a), span(b)) ? [[a, b] as const] : [])));
    for (const [a, b] of pairs) {
      const both = (choice: Choice) => takesSubject(a.subjectId.toString(), list, all, choice) && takesSubject(b.subjectId.toString(), list, all, choice);
      const hit = changes.find((c) => both(c.after) && !both(c.before));
      if (!hit) continue;
      const names = await Subject.find({ tenantId: school, _id: { $in: [a.subjectId, b.subjectId] } }).select("name").lean();
      const nameOf = (id: Types.ObjectId) => names.find((s) => s._id.equals(id))?.name ?? "A subject";
      throw ApiError.conflict(
        `${nameOfChild.get(hit.studentId)} would have ${nameOf(a.subjectId)} and ${nameOf(b.subjectId)} at the same time on ${shortDay(a.date.toISOString().slice(0, 10))}. Move one of the papers first.`,
        "CHOICE_CLASH"
      );
    }
  }
}
