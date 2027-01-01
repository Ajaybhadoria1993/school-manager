import { useFeatureOff } from "../features/featureFlags";
import { useGetWaitingLeavesQuery } from "../redux/api/classroomApi";
import { can, canOnSchool } from "../utils/permissions";
import { todayInIndia } from "../utils/students";
import { useAuth } from "./useAuth";

/**
 * How many leaves wait for an answer, of the ones this person may see: the menu's Leave row and the page's tabs, from one request. A leave
 * nobody answered leaves `new` the day after its last day. Nothing is asked for a person who sees no leave, or while the school's Leave is off.
 */
export function useLeaveCounts() {
  const { user } = useAuth();
  const off = useFeatureOff("leave");
  const sees = can(user, "leaves.view") || canOnSchool(user, "staffleaves.view");
  const counts = useGetWaitingLeavesQuery(todayInIndia(), { skip: off || !sees }).data?.data;
  return {
    counts,
    /** All that are new, whoever they are of (the number on the menu). */
    waiting: (counts?.students?.new ?? 0) + (counts?.teachers?.new ?? 0) + (counts?.staff?.new ?? 0),
  };
}
