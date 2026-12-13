import { useMedium } from "./useMedium";

/**
 * What Add teacher and Add staff send for "Also works in" (components/people/SidesPicker.tsx): the ticked boards, only from the school admin,
 * only with login access, and never the one the person is being added on.
 */
export function useChosenSides(value: string[], login: boolean): { mediumIds?: string[] } {
  const { mediums, current, isAdmin } = useMedium();
  const chosen = isAdmin && login ? value.filter((id) => id !== current?.id && mediums.some((m) => m.id === id)) : [];
  return chosen.length > 0 ? { mediumIds: chosen } : {};
}
