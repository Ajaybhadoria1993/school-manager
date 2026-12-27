/**
 * The next roll number of a section (or of a class without sections), going on with the way that school numbers it (2026-12-27, owner:
 * "har school ka pattern alag hota h"). Schools write 1, 2, 3..., or 101, 102... for Class 1, or 2026001, 2026002..., or 10, 20, 30...
 *
 *  - The step: the gap most numbers are apart, when at least two gaps and half of them agree (10, 20, 30, 40 → 10); else 1.
 *  - The run: numbers far from the others (a 545 typed among 1 to 20) are a slip, not the pattern. The numbers are cut where two are
 *    more than ten steps apart; the run with the most numbers wins (the same count: the later run, a school's newer numbering).
 *  - The next one: the last of the run plus the step, passing over every number that is taken already, so it is never one a student of
 *    that section has (a student who left keeps theirs too: the database holds one number once in a section and year).
 *
 * `given`: the numbers of the students who sit there now (the pattern); `taken`: every number used in that section this year.
 * Nothing given: 1 (or the first free one). Null once past `max`.
 */
export function nextRollInPattern(given: readonly (number | null | undefined)[], taken: Iterable<number | null | undefined>, max: number): number | null {
  const used = new Set<number>();
  for (const n of taken) if (typeof n === "number") used.add(n);
  const rolls = [...new Set(given.filter((n): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 1))].sort((a, b) => a - b);
  for (const n of rolls) used.add(n);

  let step = 1;
  let next = 1;
  if (rolls.length > 0) {
    const gaps = rolls.slice(1).map((n, i) => n - rolls[i]);
    const counts = new Map<number, number>();
    for (const g of gaps) counts.set(g, (counts.get(g) ?? 0) + 1);
    let common = 1;
    let most = 0;
    for (const [gap, count] of counts) if (count > most || (count === most && gap < common)) [common, most] = [gap, count];
    if (most >= 2 && most * 2 >= gaps.length) step = common;

    // The runs: cut where two numbers are more than ten steps apart.
    const runs: number[][] = [[rolls[0]]];
    for (let i = 1; i < rolls.length; i++) {
      if (rolls[i] - rolls[i - 1] > step * 10) runs.push([]);
      runs[runs.length - 1].push(rolls[i]);
    }
    // The longest run; the same length: the later one (the loop keeps the last of the longest).
    const run = runs.reduce((best, r) => (r.length >= best.length ? r : best));
    next = run[run.length - 1] + step;
  }

  while (next <= max && used.has(next)) next += step;
  return next > max ? null : next;
}
