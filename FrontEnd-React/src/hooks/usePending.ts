import { useGetQrRequestsQuery, useGetTenantCountsQuery } from "../redux/api/tenantApi";
import { useAuth } from "./useAuth";

const POLL_MS = 60_000;

/**
 * The "waiting for approval" number in the sidebar, for the super admin only (0 for everyone else): new schools and new-QR requests.
 * It is asked again every minute while the tab is visible, and whenever one of them is invited or decided
 * (those requests mark it as stale, see redux/api/tenantApi.ts).
 */
export function usePending() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "super_admin";
  const options = { skip: !isSuperAdmin, pollingInterval: POLL_MS, skipPollingIfUnfocused: true };
  const { data } = useGetTenantCountsQuery(undefined, options);
  const { data: qr } = useGetQrRequestsQuery(undefined, options);
  // The badge is a convenience: if the call fails the number just stays as it was.
  return { pending: isSuperAdmin ? (data?.data.pending ?? 0) + (qr?.data?.length ?? 0) : 0 };
}
