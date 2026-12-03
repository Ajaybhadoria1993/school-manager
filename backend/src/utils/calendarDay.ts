/**
 * A real calendar day written "YYYY-MM-DD" ("2026-02-30" and "0000-00-00" are not). Never throws: `new Date("0000-00-00")` is an Invalid Date,
 * and asking it for `toISOString()` throws a RangeError, which reached the caller as a 500 instead of the 400 a wrong date deserves.
 */
export function isRealDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
