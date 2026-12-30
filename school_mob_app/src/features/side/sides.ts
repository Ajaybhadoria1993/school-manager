import type { SchoolSide } from '@/core/session/types';

/** What a side is called: its medium, with the branch before it only when there is more than one branch to tell apart. */
export function sideName(side: SchoolSide, sides: SchoolSide[]): string {
  const branches = new Set(sides.flatMap(s => (s.branch ? [s.branch.key] : [])));
  return [branches.size > 1 ? side.branch?.name : '', side.label]
    .filter(Boolean)
    .join(' · ');
}
