/**
 * What a person's name is made of: letters of any script (with their marks, so Hindi matras count), spaces and . ' - ( ). No digits,
 * emoji or other signs: "Ria123" and "12345" are slips of the keyboard. The website and the app repeat this rule and these words.
 */
export const PERSON_NAME = /^(?:[\p{L}\p{M} .'’()-]|\u200C|\u200D)+$/u;
export const nameLettersMessage = (what: string) => `The ${what} can have only letters (no numbers or symbols)`;
/** A whole name: at least one letter, and nothing but what a name is made of. */
export const isPersonName = (value: string): boolean => /\p{L}/u.test(value) && PERSON_NAME.test(value);
