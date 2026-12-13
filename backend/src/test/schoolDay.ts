/** The `n`th day after `day` that is not a Sunday: a day still to come on which a test or an exam may be set (NOT_A_SCHOOL_DAY). */
export function schoolDayAfter(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00.000Z`);
  for (let left = n; left > 0; ) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (d.getUTCDay() !== 0) left -= 1;
  }
  return d.toISOString().slice(0, 10);
}

/**
 * A test that takes attendance "today" needs today to be a day the school runs: the server refuses a Sunday (NOT_A_SCHOOL_DAY), and a test
 * suite that failed one day a week would be a trap. The newest day on or before `day` that is not a Sunday (the test schools have no special days).
 */
export function schoolDayOnOrBefore(day: string): string {
  const d = new Date(`${day}T00:00:00.000Z`);
  while (d.getUTCDay() === 0) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
