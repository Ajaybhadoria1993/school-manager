/** A number as letters (0 → "A", 26 → "AA"), for test people who must differ: a person's name takes no digits. */
export function letters(n: number): string {
  const head = n >= 26 ? letters(Math.floor(n / 26) - 1) : "";
  return head + String.fromCharCode(65 + (n % 26));
}
