/**
 * What a class or section is called wherever it is shown (the project owner's rule, 2026-11-17, made project-wide 2026-12-08):
 *  - a class with no section or ONE section is just the class, "Class 5": the lone "A" says nothing and is never shown;
 *  - a class with two or more is "Class 5A", "Class 5B". The letter is joined to a class name that ends in a number; any other name
 *    keeps the dash so it still reads well ("Nursery - A", "Class 11 Science - A", "Class 5 - Rose").
 * Only the name shown changes: the section itself (its id, its students, its timetable) stays as it is.
 * The frontend and the app have the same rule (`sectionedName` in FrontEnd-React/src/utils/academics.ts).
 */
export function sectionedName(className: string, sectionName: string | null | undefined, sectionCount: number): string {
  if (!sectionName || sectionCount <= 1) return className;
  return /\d$/.test(className) && /^[A-Za-z]{1,2}$/.test(sectionName) ? `${className}${sectionName}` : `${className} - ${sectionName}`;
}

/** How many sections each class has, by class id, from a list of sections (each with its classId). */
export function sectionCounts(sections: readonly { classId: { toString(): string } }[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const s of sections) counts.set(s.classId.toString(), (counts.get(s.classId.toString()) ?? 0) + 1);
  return counts;
}
