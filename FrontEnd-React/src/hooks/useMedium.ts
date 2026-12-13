import { useCallback, useEffect } from "react";
import { useAppDispatch, useAppSelector } from "../redux/hooks";
import { mediumChanged } from "../redux/slices/mediumSlice";
import type { BranchInfo, SchoolSide } from "../types";

/**
 * The mediums a person can move between and which one is open (backend: tenants/services/medium.service.ts): all of the school's for its
 * administrator, the ones they work in for a teacher or a staff member (the server lists them only when there are two). A school with one
 * medium has nothing to switch, and everyone else simply works on the medium their login belongs to.
 */
export function useMedium() {
  const dispatch = useAppDispatch();
  const mediumId = useAppSelector((state) => state.medium.mediumId);
  const role = useAppSelector((state) => state.auth.user?.role);
  const sides = useAppSelector((state) => state.auth.tenant?.mediums);
  const isAdmin = role === "school_admin";
  const mediums = role !== "parent" && role !== "student" && sides && sides.length > 1 ? sides : [];
  const first = mediums[0] ?? null;
  const current = mediums.find((m) => m.id === mediumId) ?? first;

  // A medium remembered by the tab that this school does not have (another school's, one that is gone): forgotten once the school is known.
  const known = !!sides;
  const stale = !!mediumId && known && !mediums.some((m) => m.id === mediumId);
  useEffect(() => {
    if (stale) dispatch(mediumChanged(null));
  }, [stale, dispatch]);

  // The first medium is the school's own record, so it needs no naming.
  const firstId = first?.id;
  const choose = useCallback((id: string) => dispatch(mediumChanged(id === firstId ? null : id)), [dispatch, firstId]);

  // A school with more than one branch: each side belongs to one. The branches in the order of their sides, and the open one's sides.
  const branches: (BranchInfo & { firstSide: SchoolSide })[] = [];
  for (const side of mediums) if (side.branch && !branches.some((b) => b.key === side.branch?.key)) branches.push({ ...side.branch, firstSide: side });
  const branch = current?.branch ?? null;
  const branchSides = branch ? mediums.filter((m) => m.branch?.key === branch.key) : mediums;

  return { mediums, current, choose, isAdmin, branches: branches.length > 1 ? branches : [], branch, branchSides };
}
