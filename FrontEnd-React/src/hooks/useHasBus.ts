import { useGetMyBusQuery } from "../redux/api/transportApi";
import type { AuthUser } from "../types";
import { isDriver } from "../utils/permissions";

/** The people who work for the school and may be given a bus to ride (a teacher or a staff member of any kind; a driver drives it, he does not ride it). */
const RIDERS = ["teacher", "principal", "accountant", "receptionist", "management", "staff"];

/**
 * Whether the signed-in teacher or staff member has a school bus (2026-12-15): the menu shows My bus only then. One small read, kept for ten
 * minutes; a person who cannot ride one (a parent, a driver, the platform team) asks nothing.
 */
export function useHasBus(user: AuthUser | null | undefined): boolean {
  const eligible = !!user && RIDERS.includes(user.role) && !isDriver(user);
  const { data } = useGetMyBusQuery(undefined, { skip: !eligible, refetchOnMountOrArgChange: 600 });
  return eligible && !!data?.data.assigned;
}
