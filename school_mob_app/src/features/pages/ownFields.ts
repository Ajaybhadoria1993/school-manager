/** The school's own fields (Teachers and Staff > Manage fields, on the website) inside a person, with their answers. */
import { fullDay } from './format';
import { read } from './http';

export interface OwnField {
  key: string;
  label: string;
  type: string;
  mode?: string;
}

export type OwnAnswer = string | number | boolean | null | undefined;
export type OwnAnswers = Record<string, string | number | boolean>;

/** The fields the school asks. They are extra: the list is still shown when they cannot be read. */
export const readOwnFields = (url: string): Promise<OwnField[]> =>
  read<{ customFields?: OwnField[] }>(url)
    .then(s => (s.customFields ?? []).filter(f => f.mode !== 'hidden'))
    .catch(() => []);

/** As the website writes an answer; a dash when there is none. */
export const ownText = (type: string, answer: OwnAnswer): string => {
  if (answer === undefined || answer === null || answer === '') {
    return '-';
  }
  if (type === 'yesNo') {
    return answer ? 'Yes' : 'No';
  }
  return type === 'date' ? fullDay(String(answer)) : String(answer);
};

export const ownLines = (
  fields: OwnField[],
  answers: OwnAnswers | undefined,
): [string, string][] =>
  fields.map(f => [f.label, ownText(f.type, answers?.[f.key])]);
