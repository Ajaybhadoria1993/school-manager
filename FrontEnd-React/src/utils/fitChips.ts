/**
 * How many chips of these widths stand in one line of `available` pixels. When not all do, room is kept for the "+N more" chip (`more`) after
 * them. At least one is always named (it is cut short if it must be).
 */
export function chipsThatFit(widths: number[], available: number, gap: number, more: number): number {
  const line = (count: number) => widths.slice(0, count).reduce((sum, w) => sum + w, 0) + gap * Math.max(0, count - 1);
  if (line(widths.length) <= available) return widths.length;
  let count = widths.length - 1;
  while (count > 1 && line(count) + gap + more > available) count -= 1;
  return Math.max(1, count);
}
