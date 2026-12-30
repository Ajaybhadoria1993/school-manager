import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { Allotment } from "../../subjects/models/Allotment";
import { resolveUnit } from "../../timetable/services/unit";
import { User } from "../../users/models/User";
import { Syllabus } from "../models/ClassWork";
import { SubjectTarget, type ITargetLine } from "../models/SubjectTarget";
import type { ProgressQuery, SaveTargetsInput, TargetsQuery } from "../schemas/classroom.schemas";
import { RUNNER_ROLES, teacherOfUser, teachesIn, timetableTeaching, unitFilter } from "./access";
import { fromDay, toDay } from "./calendar.service";
import { ownNames } from "./chapters";
import type { Caller } from "./leave.service";
import { ProgressService } from "./progress.service";

/**
 * Subject targets (2026-12-08, the owner; docs/teaching-progress.md > Targets): the subject teacher writes how far the course will go and by
 * when ("Chapter 1 to 5, by 30 Sep, Before month end"). The class teacher sees every subject of their class, the school every class. A line is
 * added, changed or taken off any time: no lock and no request (2026-12-29, the owner).
 */

const key = (r: { classId: unknown; sectionId?: unknown; subjectId: unknown }) => `${String(r.classId)}:${r.sectionId ? String(r.sectionId) : ""}:${String(r.subjectId)}`;
const NOT_THEIR_TARGET = () => ApiError.forbidden("Only this subject's teacher writes its targets.", "NOT_THEIR_SUBJECT");
const TARGET_NOT_FOUND = () => ApiError.notFound("This target is not one of the subject's targets.", "TARGET_NOT_FOUND");

/** What a line says of its chapters: which ones and their names, or, for one that never said which, only how many. */
interface Span {
  chapters: number;
  from?: number;
  to?: number;
  names?: string[];
}
function spanOf(l: Partial<Span>): Span {
  if (!l.from || !l.to) return { chapters: l.chapters ?? 0 };
  const names = l.names?.some(Boolean) ? { names: l.names } : {};
  return { chapters: l.to - l.from + 1, from: l.from, to: l.to, ...names };
}
const lineDto = (l: ITargetLine) => ({ id: l._id.toString(), ...spanOf(l), by: toDay(l.by), when: l.when });
/** The line with the syllabus's names: a chapter the syllabus names goes by that name, another by what the teacher wrote in the target. */
function withNames(line: ReturnType<typeof lineDto>, syllabus: string[]) {
  const { from, names } = line;
  if (!from) return line;
  const all = Array.from({ length: line.chapters }, (_, i) => syllabus[from - 1 + i] || names?.[i] || "");
  return all.some(Boolean) ? { ...line, names: all } : line;
}
const byDate = (a: { by: string }, b: { by: string }) => a.by.localeCompare(b.by);

export class TargetService {
  /**
   * Every subject the caller may see (as teaching progress shows them: a teacher their own subjects and, as class teacher, every subject of
   * their class; the school every class), each with its targets, the names of its syllabus's chapters (`syllabus`) and how many are done (`topicsDone` of
   * `topicsTotal`: the names the phone app reads). `mine`: the caller teaches it.
   */
  static async list(tenantId: string, caller: Caller, query: TargetsQuery) {
    const scope = await ProgressService.scope(tenantId, caller, { classId: query.classId, sectionId: query.sectionId } as ProgressQuery);
    const { school, yearId, rows, classes } = scope;
    if (!yearId || rows.length === 0) return { classes, rows: [] };
    const match = { tenantId: school, academicYearId: yearId, classId: { $in: [...new Set(rows.map((r) => r.classId))].map((id) => new Types.ObjectId(id)) } };
    const [plans, targets] = await Promise.all([Syllabus.find(match).select("classId sectionId subjectId chapters.name chapters.completedOn").lean(), SubjectTarget.find(match).lean()]);
    const planOf = new Map(plans.map((p) => [key(p), p]));
    const targetOf = new Map(targets.map((t) => [key(t), t]));
    return {
      classes,
      rows: rows.map((r) => {
        const chapters = planOf.get(key(r))?.chapters ?? [];
        const target = targetOf.get(key(r));
        const syllabus = ownNames(chapters);
        const lines = (target?.lines ?? []).map((l) => withNames(lineDto(l), syllabus)).sort(byDate);
        return {
          classId: r.classId,
          sectionId: r.sectionId,
          classLabel: r.classLabel,
          subjectId: r.subjectId,
          subjectName: r.subjectName,
          teacherName: r.teacherName,
          mine: r.mine,
          setBy: target && lines.length > 0 ? { name: target.setBy.name, at: target.updatedAt.toISOString() } : null,
          topicsDone: chapters.filter((c) => c.completedOn).length,
          topicsTotal: chapters.length,
          syllabus,
          lines,
        };
      }),
    };
  }

  /**
   * Saves the targets of one subject of a class: `lines` is the whole list (a new line has no id; a saved one left out is taken off).
   * Its teacher and the school write them, any time.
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

    // A name the syllabus gives is not kept with the target too: a chapter renamed there would still go by its old name here.
    const plan = await Syllabus.findOne(filter).select("chapters.name").lean();
    const syllabus = ownNames(plan?.chapters ?? []);
    const lines = input.lines.map((l) => {
      const was = l.id ? saved.get(l.id) : undefined;
      const names = l.names?.map((name, i) => (name === syllabus[(l.from ?? 1) - 1 + i] ? "" : name));
      // An older app knows only how many: a line it sends back as it was keeps its chapters and their names.
      const span = l.from === undefined && was && was.chapters === l.chapters ? spanOf(was) : spanOf({ ...l, names });
      return { id: l.id, ...span, by: l.by, when: l.when };
    });
    const sent = new Map(lines.flatMap((l) => (l.id ? [[l.id, l] as const] : [])));
    const differs = (id: string) => {
      const now = sent.get(id);
      const was = saved.get(id)!;
      const chaptersOf = (l: Span) => JSON.stringify([l.chapters, l.from, l.to, l.names]);
      return !now || chaptersOf(now) !== chaptersOf(was) || now.by !== was.by || now.when !== was.when;
    };
    if (![...saved.keys()].some(differs) && !lines.some((l) => !l.id)) return { saved: false };

    const user = await User.findById(caller.userId).select("name").lean();
    const kept = lines.map(({ id, by, ...l }) => ({ ...l, _id: id ? new Types.ObjectId(id) : new Types.ObjectId(), by: fromDay(by) }));
    await SubjectTarget.updateOne(filter, { $set: { lines: kept, setBy: { userId: new Types.ObjectId(caller.userId), name: user?.name ?? "The school" } } }, { upsert: true });
    return { saved: true };
  }
}
