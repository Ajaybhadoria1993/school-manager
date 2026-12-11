/** What a person's name is made of, as the server holds it (backend/src/utils/personName.ts): letters of any script, spaces and . ' - ( ). */
const PERSON_NAME = /^(?:[\p{L}\p{M} .'’()-]|\u200C|\u200D)+$/u;
export const isPersonName = (value: string): boolean => /\p{L}/u.test(value) && PERSON_NAME.test(value.trim());
export const nameLettersMessage = (what: string) => `The ${what} can have only letters (no numbers or symbols)`;
