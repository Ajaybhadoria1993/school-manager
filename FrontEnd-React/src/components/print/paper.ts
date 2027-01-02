/** A4 in the browser's pixels, a hair smaller, so that a printer never adds an empty page for a part of a millimetre. */
export const paperSize = (wide?: boolean) => (wide ? { width: 1122, height: 791 } : { width: 793, height: 1120 });
export const PAPER_EDGE = 34;
export const FOOT = 26;

/** The letters of a list: as they are, smaller for many columns, and smallest for the widest (see ListPrinter). */
export const SIZES = [
  { font: 12.5, pad: "5px 7px" },
  { font: 10.5, pad: "4px 4px" },
  { font: 8.5, pad: "3px 2px" },
];
