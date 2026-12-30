import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { examVerdicts } from "../../exams/services/verdicts";
import { DEFAULT_PASS_PERCENT } from "../constants";
import type { IPromotionBatch, IPromotionEntry } from "../models/PromotionBatch";
import { noStayIn, targetOf, type Targets } from "./promotionPlaces";

/** What a student needs to go up: this percent in every subject, except in the classes where nobody is held back. */
export interface PassRule {
  passPercent: number;
  noStay: (classId: Types.ObjectId) => boolean;
}

export const passRule = (targets: Targets, by: Pick<IPromotionBatch, "passPercent" | "noStayUpTo">): PassRule => ({
  passPercent: by.passPercent ?? DEFAULT_PASS_PERCENT,
  noStay: noStayIn(targets, by.noStayUpTo),
});

/** The class up to which nobody is held back, as asked for (left out: as it was), when it is one of the school's. */
export function noStayAsked(targets: Targets, asked: string | null | undefined, by: Pick<IPromotionBatch, "noStayUpTo">): Types.ObjectId | null {
  if (asked === undefined) return by.noStayUpTo ?? null;
  if (asked === null) return null;
  if (targetOf(targets, asked)) return new Types.ObjectId(asked);
  throw ApiError.badRequest("Choose a class of your school.", "CLASS_NOT_FOUND", [{ path: "noStayUpTo", message: "Choose a class of your school" }]);
}

/** What a student's result says: they go up, they stay, or nothing (there is none, or a subject has still to be entered). */
export function verdictOf(e: Pick<IPromotionEntry, "fromClassId" | "percent" | "failedSubjects" | "incomplete" | "resultFrom">, rule: PassRule): "up" | "stay" | null {
  if (!e.resultFrom || typeof e.percent !== "number") return null;
  const failed = e.resultFrom === "manual" ? e.percent < rule.passPercent : (e.failedSubjects ?? []).length > 0;
  if (failed) return rule.noStay(e.fromClassId) ? "up" : "stay";
  return e.incomplete ? null : "up";
}

/** Writes what an exam says about each student on their line. A percent typed by hand stays where the exam has nothing of theirs. */
export async function readExam(school: Types.ObjectId, examId: Types.ObjectId, entries: IPromotionEntry[], passPercent: number): Promise<void> {
  const verdicts = await examVerdicts(school, examId, entries.map((e) => ({ studentId: e.studentId, classId: e.fromClassId })), passPercent);
  for (const e of entries) {
    const verdict = verdicts.get(e.studentId.toString());
    if (verdict) Object.assign(e, { percent: verdict.percent, failedSubjects: verdict.failed, incomplete: verdict.incomplete, resultFrom: "exam" });
    else if (e.resultFrom === "exam") Object.assign(e, { percent: null, failedSubjects: [], incomplete: false, resultFrom: null });
  }
}
