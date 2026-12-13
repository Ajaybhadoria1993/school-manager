import { Types } from "mongoose";
import { indiaNow } from "../../../utils/clock";
import { Substitution } from "../models/Substitution";
import type { Unit } from "./unit";
import type { World } from "./world";

export interface OneDayDto {
  id: string;
  date: string;
  period: number;
  subjectId: string;
  /** Who takes that period on that date. */
  teacher: { id: string; name: string };
}

/** The periods of a class given to another teacher for one date, today and the days to come. */
export async function oneDayList(tenantId: string, unit: Unit, world: World): Promise<OneDayDto[]> {
  const rows = await Substitution.find({
    tenantId: new Types.ObjectId(tenantId),
    academicYearId: unit.yearId,
    classId: new Types.ObjectId(unit.classId),
    sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null,
    planned: true,
    date: { $gte: indiaNow().date },
  })
    .sort({ date: 1, period: 1 })
    .lean();
  return rows.map((r) => {
    const id = r.substituteTeacherId.toString();
    return { id: r._id.toString(), date: r.date, period: r.period, subjectId: r.subjectId.toString(), teacher: { id, name: world.teachers.get(id)?.name ?? "A teacher" } };
  });
}
