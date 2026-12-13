/** Making a joining or experience letter on the phone: the same words and rules as the website (docs/letters.md). */

export type LetterKind = 'joining' | 'experience';
export type LetterPersonType = 'teacher' | 'staff';

export const LETTER_NAMES: Record<LetterKind, string> = {
  joining: 'Joining letter',
  experience: 'Experience letter',
};

export interface LetterPerson {
  key: string;
  type: LetterPersonType;
  id: string;
  name: string;
  post: string;
  employeeCode: string | null;
  joiningDate: string | null;
  working: boolean;
  hasLogin: boolean;
  joining: { number: string; issuedOn: string } | null;
  experience: { number: string; issuedOn: string } | null;
}

export interface LettersOverview {
  schoolName: string;
  people: LetterPerson[];
  templates: Record<LetterKind, { key: string; name: string; body: string }>;
}

export interface LetterBoxes {
  post: string;
  joiningDate: string;
  lastDay: string;
  salary: string;
  probation: string;
  timing: string;
}

export const MAX_LETTER_BODY = 5000;
export const MAX_POST = 80;
export const MAX_LETTER_LINE = 80;

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const WORD = /\{([^{}\n]*)\}/g;
/** What a letter may do without: the line of an empty one is left out. */
const OPTIONAL = new Set(['salary', 'probation', 'timing', 'employee code']);

/** "2026-06-12" -> "12 June 2026"; '' for no day. */
export function letterDay(day: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  return match
    ? `${Number(match[3])} ${MONTHS[Number(match[2]) - 1]} ${match[1]}`
    : '';
}

/** The template with the words put in; the line of an empty salary, probation, timing or code goes. */
export function fillLetter(
  template: string,
  words: Record<string, string>,
): string {
  const valueOf = (name: string) => words[name.trim().toLowerCase()];
  return template
    .split('\n')
    .filter(
      line =>
        ![...line.matchAll(WORD)].some(
          ([, name]) =>
            OPTIONAL.has(name.trim().toLowerCase()) && !valueOf(name)?.trim(),
        ),
    )
    .map(line =>
      line.replace(
        WORD,
        (whole, name: string) => valueOf(name)?.trim() || whole,
      ),
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function letterWords(
  person: { name: string; employeeCode: string | null },
  schoolName: string,
  boxes: LetterBoxes,
): Record<string, string> {
  return {
    name: person.name,
    'school name': schoolName,
    post: boxes.post.trim(),
    'joining date': letterDay(boxes.joiningDate),
    'last working day': letterDay(boxes.lastDay),
    salary: boxes.salary.trim(),
    probation: boxes.probation.trim(),
    timing: boxes.timing.trim(),
    'employee code': person.employeeCode ?? '',
  };
}

export type LetterProblems = Partial<
  Record<keyof LetterBoxes | 'body', string>
>;

/** What is wrong with the boxes, in the server's words. */
export function checkLetter(
  kind: LetterKind,
  boxes: LetterBoxes,
  body: string,
  today: string,
): LetterProblems {
  const found: LetterProblems = {};
  if (!boxes.post.trim()) {
    found.post = 'Enter the post';
  }
  if (!boxes.joiningDate) {
    found.joiningDate = 'Enter the joining date';
  }
  if (kind === 'experience') {
    if (!boxes.lastDay) {
      found.lastDay = 'Enter the last working day';
    } else if (boxes.lastDay > today) {
      found.lastDay = 'The last working day cannot be in the future';
    } else if (boxes.joiningDate && boxes.lastDay < boxes.joiningDate) {
      found.lastDay = 'The last working day cannot be before the joining date';
    }
  }
  if (!body.trim()) {
    found.body = 'Write the letter';
  }
  return found;
}

/** The request body for `POST /letters/people/:type/:id`. */
export function letterInput(
  kind: LetterKind,
  boxes: LetterBoxes,
  body: string,
) {
  return {
    kind,
    post: boxes.post.trim(),
    joiningDate: boxes.joiningDate,
    ...(kind === 'joining'
      ? {
          salary: boxes.salary.trim(),
          probation: boxes.probation.trim(),
          timing: boxes.timing.trim(),
        }
      : { lastDay: boxes.lastDay }),
    body: body.trim(),
  };
}
