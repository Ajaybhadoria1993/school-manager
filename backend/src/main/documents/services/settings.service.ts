import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { GRADE_BANDS, PASS_PERCENT, type MarksEntry } from "../constants";
import { DocumentSettings, type IGradeBand } from "../models/DocumentSettings";

export interface SettingsDto {
  passPercent: number;
  gradeBands: IGradeBand[];
  marksEntry: MarksEntry;
  principalName: string | null;
  /** True while the school has not saved its own: it has the usual scale. */
  isDefault: boolean;
}

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(id.toString());

const USUAL = (): IGradeBand[] => GRADE_BANDS.map((b) => ({ ...b }));
const isUsual = (s: { passPercent: number; gradeBands: IGradeBand[] }) =>
  s.passPercent === PASS_PERCENT && s.gradeBands.length === GRADE_BANDS.length && s.gradeBands.every((b, i) => b.min === GRADE_BANDS[i].min && b.grade === GRADE_BANDS[i].grade);

/** The school's grading, as the report cards read it. */
export class DocumentSettingsService {
  static async get(tenantId: string | Types.ObjectId): Promise<SettingsDto> {
    const saved = await DocumentSettings.findOne({ tenantId: asId(tenantId) }).lean();
    if (!saved) return { passPercent: PASS_PERCENT, gradeBands: USUAL(), marksEntry: "teacher", principalName: null, isDefault: true };
    return { passPercent: saved.passPercent, gradeBands: saved.gradeBands.map((b) => ({ min: b.min, grade: b.grade })), marksEntry: saved.marksEntry ?? "teacher", principalName: saved.principalName ?? null, isDefault: isUsual(saved) };
  }

  static async save(tenantId: string, userId: string, input: { passPercent?: number; gradeBands?: IGradeBand[]; marksEntry?: MarksEntry; principalName?: string | null }): Promise<SettingsDto> {
    const school = asId(tenantId);
    // Best first; the server writes the order, so a school may list them in any order.
    const given = {
      ...(input.passPercent === undefined ? {} : { passPercent: input.passPercent }),
      ...(input.gradeBands ? { gradeBands: [...input.gradeBands].sort((a, b) => b.min - a.min) } : {}),
      ...(input.marksEntry ? { marksEntry: input.marksEntry } : {}),
      ...(input.principalName === undefined ? {} : { principalName: input.principalName }),
    };
    const usual = { passPercent: PASS_PERCENT, gradeBands: USUAL() };
    const first = Object.fromEntries(Object.entries(usual).filter(([key]) => !(key in given)));
    await DocumentSettings.updateOne(
      { tenantId: school },
      { $set: { ...given, updatedBy: asId(userId) }, $setOnInsert: { tenantId: school, ...first } },
      { upsert: true, runValidators: true }
    ).catch((err) => {
      throw (err as { code?: number }).code === 11000 ? ApiError.conflict("Someone saved at the same moment. Please try again.", "SETTINGS_BUSY") : err;
    });
    return DocumentSettingsService.get(tenantId);
  }

  /** Puts the school's scale and pass mark back to the usual ones; the principal's name stays. */
  static async reset(tenantId: string): Promise<SettingsDto> {
    await DocumentSettings.updateOne({ tenantId: asId(tenantId) }, { $set: { passPercent: PASS_PERCENT, gradeBands: USUAL() } });
    return DocumentSettingsService.get(tenantId);
  }
}
