import { Types } from "mongoose";
import { TIMETABLE_WEEKS } from "../constants";
import { BASE_WEEK, Timetable } from "../models/Timetable";
import type { GridResetInput } from "../schemas/timetable.schemas";
import { dropMainTeachers, followWeekOneWhereSame, GridService, type GridView } from "./grid.service";
import { adoptMainTeachers } from "./mainTeacher";
import { OneDayService } from "./oneDay.service";
import { resolveUnit } from "./unit";
import { loadWorld, unitKey } from "./world";

type StoredCell = { day: number; period: number; lessons: { subjectId: Types.ObjectId; teacherId?: Types.ObjectId | null; room?: string | null }[] };

/**
 * Reset timetable (2026-12-25, the owner: "week 1 reset kiya to sirf week 1 ka ho na ki charon week ka; checkbox do week 2 week 3 week 4, agar checked
 * hai to wahan bhi hata denge; ek din ke liye bhi kisi ko change kiya to wo bhi hat jayega"). The week on screen and the weeks ticked with it are emptied
 * (or, `teachersOnly`, lose their teachers and keep their subjects). A week that is not ticked keeps what it has: one that followed Week 1 gets Week 1's
 * timetable as its own first, so emptying Week 1 does not empty it. The class's one-day changes of today and the days to come in those weeks go too.
 * Only lessons are taken away here, so nothing can clash.
 */
export class ResetService {
  static async reset(tenantId: string, userId: string, input: GridResetInput): Promise<GridView> {
    const unit = await resolveUnit(tenantId, input.classId, input.sectionId);
    const key = unitKey(unit.classId, unit.sectionId);
    const world = await loadWorld(tenantId, unit.yearId, { week: 1 });
    const stored = world.timetables.get(key);
    const own = stored?.ownWeeks ?? [];
    const weeks = [...new Set([input.week, ...input.alsoWeeks])].sort((a, b) => a - b);
    const filter = { tenantId: new Types.ObjectId(tenantId), academicYearId: unit.yearId, classId: new Types.ObjectId(unit.classId), sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null };
    const at = (w: number) => ({ ...filter, week: w === 1 ? BASE_WEEK : w });
    const by = new Types.ObjectId(userId);
    const emptied = (cells: StoredCell[]) => (input.teachersOnly ? cells.map((c) => ({ day: c.day, period: c.period, lessons: c.lessons.map((l) => ({ subjectId: l.subjectId, teacherId: null, room: l.room ?? null })) })) : []);
    const weekOne = (await Timetable.findOne(at(1)).select("cells").lean())?.cells ?? [];

    // The weeks that follow Week 1 and are not ticked keep what they have, before Week 1 changes.
    if (weeks.includes(1) && weekOne.length > 0) {
      for (const w of TIMETABLE_WEEKS) {
        if (w > 1 && !own.includes(w) && !weeks.includes(w)) await GridService.upsert(at(w), { $set: { cells: weekOne, style: stored?.style ?? "subjects", updatedBy: by } });
      }
    }
    for (const w of weeks) {
      if (w === 1 || own.includes(w)) {
        const doc = w === 1 ? { cells: weekOne } : await Timetable.findOne(at(w)).select("cells").lean();
        if (doc) await Timetable.updateOne(at(w), { $set: { cells: emptied(doc.cells), updatedBy: by } });
      } else if (!weeks.includes(1) && weekOne.length > 0) {
        // It follows Week 1, which stays: it gets a timetable of its own, empty (or Week 1's without teachers).
        await GridService.upsert(at(w), { $set: { cells: emptied(weekOne), style: stored?.style ?? "subjects", updatedBy: by } });
      }
    }

    // Only the teachers: the class's subjects name no main teacher, but only when Week 1 is reset (2026-12-25, the owner: "Week 2 reset kiya to main
    // teacher wahi rahe; chaaron week change karo tab jo select karoge wahi main teacher hoga"). The weeks not reset keep theirs by name. With Week 1
    // kept, a week reset loses the teachers given to it alone: its periods go back to the subject's main teacher.
    if (input.teachersOnly && weeks.includes(1)) {
      const dropped = new Map<string, string>();
      for (const [subjectId, info] of world.allotments.get(key) ?? new Map()) if (info.teacherId) dropped.set(subjectId, info.teacherId);
      if (dropped.size > 0) await dropMainTeachers(filter, weeks, dropped);
    } else if (!input.teachersOnly) {
      await adoptMainTeachers(tenantId, unit);
    }
    // A week left holding just what Week 1 holds (both empty, say) follows Week 1 again (2026-12-25: after every week was reset, a Week 1 filled
    // in later did not reach Weeks 2 and 4, which were kept empty of their own).
    await followWeekOneWhereSame(filter);
    await OneDayService.removeInWeeks(tenantId, userId, unit, weeks);
    return GridService.reload(tenantId, unit, input.week);
  }
}
