import { useGetRecentLogsQuery } from "../redux/api/monitoringApi";
import { useGetRoleChangesQuery } from "../redux/api/roleChangeApi";
import { useGetQrRequestsQuery, useGetTenantCountsQuery } from "../redux/api/tenantApi";
import { useAuth } from "./useAuth";

const POLL_MS = 60_000;

/**
 * The "waiting for approval" numbers in the sidebar, for the super admin only (0 for everyone else): `pending` is new schools and new-QR
 * requests, `roleChanges` is admins asking to change their own post. Asked again every minute while the tab is visible, and whenever one of
 * them is invited or decided (those requests mark them as stale, see redux/api).
 */
export function usePending() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "super_admin";
  const options = { skip: !isSuperAdmin, pollingInterval: POLL_MS, skipPollingIfUnfocused: true };
  const { data } = useGetTenantCountsQuery(undefined, options);
  const { data: qr } = useGetQrRequestsQuery(undefined, options);
  const { data: roles } = useGetRoleChangesQuery("pending", options);
  const { data: logs } = useGetRecentLogsQuery(undefined, options);
  // The badge is a convenience: if the call fails the number just stays as it was.
  return {
    pending: isSuperAdmin ? (data?.data.pending ?? 0) + (qr?.data?.length ?? 0) : 0,
    roleChanges: isSuperAdmin ? (roles?.data.items.length ?? 0) : 0,
    /** Failures kept in the last day (School health). */
    health: isSuperAdmin ? (logs?.data.count ?? 0) : 0,
  };
}
