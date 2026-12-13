import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { ChangeRequestService } from "../../requests/services/changeRequest.service";
import { Allotment } from "../../subjects/models/Allotment";
import { resolveUnit } from "../../timetable/services/unit";
import { User } from "../../users/models/User";
import { Syllabus } from "../models/ClassWork";
import { SubjectTarget, type ITargetLine } from "../models/SubjectTarget";
import type { ProgressQuery, SaveTargetsInput, TargetsQuery } from "../schemas/classroom.schemas";
import { RUNNER_ROLES, teacherOfUser, teachesIn, timetableTeaching, unitFilter } from "./access";
import { fromDay, toDay } from "./calendar.service";
import type { Caller } from "./leave.service";
import { ProgressService } from "./progress.service";

/**
 * Subject targets (2026-12-08, the owner; docs/teaching-progress.md > Targets): the subject teacher writes how far the course will go and by
 * when ("5 chapters, by 30 Sep, Before month end"). The class teacher sees every subject of their class, the school every class. A line once
 * saved is locked: a change goes through a request the school admin accepts (`subject_target`).
 */

export const TARGET_PART = "targets";
const key = (r: { classId: unknown; sectionId?: unknown; subjectId: unknown }) => `${String(r.classId)}:${r.sectionId ? String(r.sectionId) : ""}:${String(r.subjectId)}`;
const NOT_THEIR_TARGET = () => ApiError.forbidden("Only this subject's teacher writes its targets.", "NOT_THEIR_SUBJECT");
const TARGET_NOT_FOUND = () => ApiError.notFound("This target is not one of the subject's targets.", "TARGET_NOT_FOUND");

const lineDto = (l: ITargetLine) => ({ id: l._id.toString(), chapters: l.chapters, by: toDay(l.by), when: l.when });
const byDate = (a: { by: string }, b: { by: string }) => a.by.localeCompare(b.by);

export class TargetService {
  /**
   * Every subject the caller may see (as teaching progress shows them: a teacher their own subjects and, as class teacher, every subject of
   * their class; the school every class), each with its targets and how many of its topics are done. `mine`: the caller teaches it.
   */
  static async list(tenantId: string, caller: Caller, query: TargetsQuery) {
    const scope = await ProgressService.scope(tenantId, caller, { classId: query.classId, sectionId: query.sectionId } as ProgressQuery);
    const { school, yearId, rows, classes } = scope;
    if (!yearId || rows.length === 0) return { classes, rows: [] };
    const teacher = caller.role === "teacher" ? await teacherOfUser(tenantId, caller.userId) : null;
    const match = { tenantId: school, academicYearId: yearId, classId: { $in: [...new Set(rows.map((r) => r.classId))].map((id) => new Types.ObjectId(id)) } };
    const [plans, targets] = await Promise.all([Syllabus.find(match).select("classId sectionId subjectId chapters.completedOn").lean(), SubjectTarget.find(match).lean()]);
    const planOf = new Map(plans.map((p) => [key(p), p]));
    const targetOf = new Map(targets.map((t) => [key(t), t]));
    return {
      classes,
      rows: rows.map((r) => {
        const chapters = planOf.get(key(r))?.chapters ?? [];
        const target = targetOf.get(key(r));
        const lines = (target?.lines ?? []).map(lineDto).sort(byDate);
        return {
          classId: r.classId,
          sectionId: r.sectionId,
          classLabel: r.classLabel,
          subjectId: r.subjectId,
          subjectName: r.subjectName,
          teacherName: r.teacherName,
          mine: !!teacher && r.teacherId === teacher._id.toString(),
          /** What a request to change the targets names; null while none was saved. */
          targetId: target && lines.length > 0 ? target._id.toString() : null,
          setBy: target && lines.length > 0 ? { name: target.setBy.name, at: target.updatedAt.toISOString() } : null,
          topicsDone: chapters.filter((c) => c.completedOn).length,
          topicsTotal: chapters.length,
          lines,
        };
      }),
    };
  }

  /**
   * Saves the targets of one subject of a class: `lines` is the whole list. A new line (no id) is free; a line saved before is changed or
   * taken off only by the school admin, or with a request of the teacher's that the admin accepted (one save).
   */
  static async save(tenantId: string, caller: Caller, input: SaveTargetsInput) {
    const unit = await resolveUnit(tenantId, input.classId, input.sectionId ?? null);
    const filter = { ...unitFilter(tenantId, unit), academicYearId: unit.yearId, subjectId: new Types.ObjectId(input.subjectId) };
    if (!RUNNER_ROLES.includes(caller.role)) {
      const teacher = caller.role === "teacher" ? await teacherOfUser(tenantId, caller.userId) : null;
      const named = teacher ? await timetableTeaching(tenantId, teacher._id) : [];
      if (!teacher || !((await Allotment.exists({ ...filter, teacherId: teacher._id })) || teachesIn(named, unit, input.subjectId))) throw NOT_THEIR_TARGET();
    }
    const earlier = await SubjectTarget.findOne(filter).lean();
    const saved = new Map((earlier?.lines ?? []).map((l) => [l._id.toString(), lineDto(l)]));
    const ids = input.lines.flatMap((l) => l.id ?? []);
    if (ids.some((id) => !saved.has(id))) throw TARGET_NOT_FOUND();
    if (new Set(ids).size !== ids.length) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "lines", message: "A target is listed once" }]);

    const sent = new Map(input.lines.flatMap((l) => (l.id ? [[l.id, l] as const] : [])));
    const changed = [...saved].some(([id, was]) => {
      const now = sent.get(id);
      return !now || now.chapters !== was.chapters || now.by !== was.by || now.when !== was.when;
    });
    const added = input.lines.some((l) => !l.id);
    if (!changed && !added) return { saved: false };
    if (changed && earlier) await ChangeRequestService.unlock(tenantId, caller, { kind: "subject_target", targetId: earlier._id.toString(), part: TARGET_PART }, "These targets");

    const user = await User.findById(caller.userId).select("name").lean();
    const lines = input.lines.map((l) => ({ _id: l.id ? new Types.ObjectId(l.id) : new Types.ObjectId(), chapters: l.chapters, by: fromDay(l.by), when: l.when }));
    await SubjectTarget.updateOne(filter, { $set: { lines, setBy: { userId: new Types.ObjectId(caller.userId), name: user?.name ?? "The school" } } }, { upsert: true });
    return { saved: true };
  }
}
