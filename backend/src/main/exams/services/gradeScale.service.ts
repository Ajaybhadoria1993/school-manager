import type { Caller } from "../../classroom/services/leave.service";
import { GradeScale, type IGradeRange } from "../models/GradeScale";
import { asId } from "./dto";

export class GradeScaleService {
  static async read(tenantId: string, caller: Caller): Promise<{ grades: IGradeRange[] }> {
    const scale = await GradeScale.findOne({ tenantId: asId(tenantId), userId: asId(caller.userId) }).lean();
    return { grades: (scale?.grades ?? []).map((g) => ({ name: g.name, from: g.from, to: g.to })) };
  }

  /** The highest range first, as it is shown. */
  static async save(tenantId: string, caller: Caller, grades: IGradeRange[]): Promise<{ grades: IGradeRange[] }> {
    const sorted = [...grades].sort((a, b) => b.from - a.from);
    await GradeScale.updateOne({ tenantId: asId(tenantId), userId: asId(caller.userId) }, { $set: { grades: sorted } }, { upsert: true });
    return GradeScaleService.read(tenantId, caller);
  }
}
