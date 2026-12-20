import { getApiError } from "../../../utils/apiErrors";
import type { RelationNeed } from "../../../types";

/** The students Make active must ask about, when the server refused for that (409 RELATION_NEEDED); else null. */
export function relationNeeds(err: unknown): RelationNeed[] | null {
  const error = getApiError(err);
  return error?.code === "RELATION_NEEDED" && Array.isArray(error.details) ? (error.details as RelationNeed[]) : null;
}
