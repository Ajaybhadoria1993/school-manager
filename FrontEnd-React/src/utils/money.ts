/** Rupees with at most two decimals (paise), as the server holds it: compared with a tolerance, because 19.99 * 100 is not exactly 1999. */
export const atMostTwoDecimals = (value: number): boolean => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
