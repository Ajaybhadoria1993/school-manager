import { useCallback, useMemo } from "react";
import { useGetMyRequestsQuery } from "../redux/api/requestsApi";
import { useAppSelector } from "../redux/hooks";
import type { ChangeTarget, LockState } from "../types";
import { decidesRequests, latestByTarget, lockStateOf, targetKey } from "../utils/changeRequests";

/**
 * The locks of what is given once (docs/requests.md) for the signed-in person: `stateOf(target, given)` says whether it can be changed now, or a
 * request is needed, waits, or was declined. One read of the person's own requests for the whole page (none for the admin, who is never locked).
 * `refresh` after a change that used a request. `needed`: false while nothing on the page is given yet (no read then).
 */
export function useChangeLock(needed = true) {
  const user = useAppSelector((state) => state.auth.user);
  const decides = decidesRequests(user);
  const res = useGetMyRequestsQuery(undefined, { skip: decides || !user || !needed });
  const latest = useMemo(() => latestByTarget(res.data?.data.items ?? []), [res.data]);
  const stateOf = useCallback((target: ChangeTarget, given: boolean): LockState => lockStateOf(decides, given, latest.get(targetKey(target))), [decides, latest]);
  const refresh = useCallback(() => {
    if (!decides && needed) void res.refetch();
  }, [decides, needed, res]);
  return { decides, stateOf, refresh, requestOf: (target: ChangeTarget) => latest.get(targetKey(target)) };
}
