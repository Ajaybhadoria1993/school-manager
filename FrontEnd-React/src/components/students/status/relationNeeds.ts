import { getApiError } from "../../../utils/apiErrors";
import type { RelationNeed, RollNumberNeed } from "../../../types";

/** The students Make active must ask about, when the server refused for that (409 RELATION_NEEDED); else null. */
export function relationNeeds(err: unknown): RelationNeed[] | null {
  const error = getApiError(err);
  return error?.code === "RELATION_NEEDED" && Array.isArray(error.details) ? (error.details as RelationNeed[]) : null;
}

/** The students whose old roll number another student has now: Make active asks their new one (409 ROLL_NUMBER_NEEDED); else null. */
export function rollNumberNeeds(err: unknown): RollNumberNeed[] | null {
  const error = getApiError(err);
  return error?.code === "ROLL_NUMBER_NEEDED" && Array.isArray(error.details) ? (error.details as RollNumberNeed[]) : null;
}
