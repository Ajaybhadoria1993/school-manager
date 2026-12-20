import { useGetRoleChangesQuery } from "../redux/api/roleChangeApi";
import { useGetTenantCountsQuery } from "../redux/api/tenantApi";
import { useAuth } from "./useAuth";

const POLL_MS = 60_000;

/**
 * The "waiting for approval" numbers in the sidebar (schools, and admins' role change requests), for the super admin only (0 for everyone else).
 * It is asked again every minute while the tab is visible, and whenever a school is invited or decided
 * (those requests mark the counts as stale, see redux/api/tenantApi.ts).
 */
export function usePending() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "super_admin";
  const { data } = useGetTenantCountsQuery(undefined, {
    skip: !isSuperAdmin,
    pollingInterval: POLL_MS,
    skipPollingIfUnfocused: true,
  });
  const { data: roles } = useGetRoleChangesQuery("pending", { skip: !isSuperAdmin, pollingInterval: POLL_MS, skipPollingIfUnfocused: true });
  // The badge is a convenience: if the call fails the number just stays as it was.
  return { pending: isSuperAdmin ? (data?.data.pending ?? 0) : 0, roleChanges: isSuperAdmin ? (roles?.data.items.length ?? 0) : 0 };
}
