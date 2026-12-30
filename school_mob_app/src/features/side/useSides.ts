import { useSession } from '@/core/session/sessionStore';

/** The boards, mediums and branches this person can move between and the open one; null when there is nothing to switch. */
export function useSides() {
  const sides = useSession(s => s.tenant?.mediums);
  const chosen = useSession(s => s.mediumId);
  const chooseMedium = useSession(s => s.chooseMedium);
  if (!sides || sides.length < 2) {
    return null;
  }
  const open = sides.find(s => s.id === chosen) ?? sides[0];
  const choose = (id: string) => {
    if (id !== open.id) {
      // The first is the school's own record, so it needs no naming.
      void chooseMedium(id === sides[0].id ? null : id);
    }
  };
  return { sides, open, choose };
}
