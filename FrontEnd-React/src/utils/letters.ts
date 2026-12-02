/** Writing a letter from a template (docs/letters.md): the words in curly brackets are filled for the person. */

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WORD = /\{([^{}\n]*)\}/g;
/** What a letter may do without: the line of an empty one is left out. Anything else that is empty stays as a gap to fill. */
const OPTIONAL = new Set(["salary", "probation", "timing", "employee code"]);

/** "2026-06-12" -> "12 June 2026"; "" for no day. */
export function letterDay(day: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  return match ? `${Number(match[3])} ${MONTHS[Number(match[2]) - 1]} ${match[1]}` : "";
}

/** The template with the words put in. A line of a salary, probation, timing or code that is not there goes, with the empty line it would leave behind. */
export function fillLetter(template: string, words: Record<string, string>): string {
  const valueOf = (name: string) => words[name.trim().toLowerCase()];
  const kept = template
    .split("\n")
    .filter((line) => ![...line.matchAll(WORD)].some(([, name]) => OPTIONAL.has(name.trim().toLowerCase()) && !valueOf(name)?.trim()))
    .map((line) => line.replace(WORD, (whole, name: string) => valueOf(name)?.trim() || whole));
  return kept
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The value of every word a template may use, from the person and what was written in the boxes. */
export function letterWords(
  person: { name: string; employeeCode: string | null },
  schoolName: string,
  boxes: { post: string; joiningDate: string; lastDay: string; salary: string; probation: string; timing: string }
): Record<string, string> {
  return {
    name: person.name,
    "school name": schoolName,
    post: boxes.post.trim(),
    "joining date": letterDay(boxes.joiningDate),
    "last working day": letterDay(boxes.lastDay),
    salary: boxes.salary.trim(),
    probation: boxes.probation.trim(),
    timing: boxes.timing.trim(),
    "employee code": person.employeeCode ?? "",
  };
}
