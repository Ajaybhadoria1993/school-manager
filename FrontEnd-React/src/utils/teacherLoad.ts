/**
 * What a teacher was given this year, in one line (their home): the classes they teach subjects in with the periods a week, and the
 * classes they are the helper teacher of (a Pre-Primary class kept the Mother teacher way).
 */
export function givenThisYear(load: { sections: number; periodsAllotted: number }, helperOf: readonly string[]): string {
  const parts: string[] = [];
  if (load.sections > 0) parts.push(`${load.sections} class${load.sections === 1 ? "" : "es"} · ${load.periodsAllotted} periods a week`);
  if (helperOf.length > 0) parts.push(`Helper teacher of ${helperOf.join(", ")}`);
  return parts.join(" · ") || "Nothing yet";
}
