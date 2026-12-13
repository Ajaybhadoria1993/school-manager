/**
 * Rupees with at most two decimals (paise). Compared with a tolerance: 19.99 * 100 is 1998.9999999999998 in a computer, so an exact
 * comparison refused 13 of every 100 amounts with paise.
 */
export const atMostTwoDecimals = (value: number): boolean => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
