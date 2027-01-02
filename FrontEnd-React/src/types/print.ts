/** One box of a printed list. null is a dash ("nothing here"), "" is an empty box. */
export type SheetCell = string | number | null;

export interface SheetColumn {
  label: string;
  /** A second line of the heading ("out of 80", the date under the weekday). */
  sub?: string;
  align?: "left" | "center" | "right";
  bold?: boolean;
  /** A grey column: a holiday or a Sunday of an attendance register. */
  shade?: boolean;
  /** Never broken over two lines (an admission number, an amount). */
  whole?: boolean;
}

/** The rows under one heading ("Class 5", "Room 101"); a list with no parts has one group and no title. */
export interface SheetGroup {
  title?: string;
  rows: SheetCell[][];
}

/** A list on paper: every printed list of the school is one of these, so that all look alike (2027-01-02). */
export interface ListSheet {
  title: string;
  /** Under the title: the class, the days, "As on 2 Jan 2027". */
  lines?: string[];
  columns: SheetColumn[];
  groups: SheetGroup[];
  /** The last line, in bold: one box for each column. */
  total?: SheetCell[];
  notes?: string[];
  /** The paper lies on its side (a month's register, a class's marks). */
  wide?: boolean;
  /** Many narrow columns: smaller letters to start with. */
  small?: boolean;
}
