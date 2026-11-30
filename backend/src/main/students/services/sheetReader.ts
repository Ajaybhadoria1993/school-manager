import ExcelJS from "exceljs";
import { ApiError } from "../../../utils/ApiError";
import { MAX_IMPORT_COLUMNS, MAX_IMPORT_ROWS } from "../constants";

/** A spreadsheet as the import screen needs it: the column titles and every filled row, as text, with its row number in the file. */
export interface ReadSheet {
  fileName: string;
  sheetName: string;
  /** The row (1-based, as Excel numbers it) that holds the column titles. */
  headerRow: number;
  /** The column titles; an empty title becomes "Column C" so it can still be picked. */
  headers: string[];
  rows: { row: number; cells: string[] }[];
  /** Sheets of a workbook that hold a table but were not read (no column titles of people were found), so nobody is lost unnoticed. */
  skippedSheets?: string[];
}

const invalid = (message: string, code: string) => ApiError.badRequest(message, code, [{ path: "file", message }]);

/** "C" for the 3rd column. */
function columnLetter(index: number): string {
  let n = index + 1;
  let letters = "";
  while (n > 0) {
    const rest = (n - 1) % 26;
    letters = String.fromCharCode(65 + rest) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

/**
 * A cell as text. A date becomes "2016-05-14" (Excel keeps a date as a day, read here as UTC so it never shifts by a time zone); a
 * number keeps all its digits (a mobile number typed as a number); a formula gives its result; rich text and links give their text.
 */
function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (typeof value === "string") return value.trim();
  if (typeof value === "object") {
    if ("richText" in value && Array.isArray(value.richText)) return value.richText.map((part) => part.text).join("").trim();
    if ("formula" in value || "sharedFormula" in value) return cellText((value as { result?: ExcelJS.CellValue }).result ?? null);
    if ("text" in value) return String((value as { text: unknown }).text ?? "").trim();
  }
  return "";
}

/**
 * A CSV file as rows of text: quotes, doubled quotes, line breaks inside quotes, a byte-order mark, and a comma, semicolon or tab
 * as the separator (whichever the first line uses most). Nothing is turned into a number or a date: "05-04-2016" stays as written.
 */
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^﻿/, "");
  const firstLine = source.split(/\r?\n/, 1)[0] ?? "";
  const separator = [",", ";", "\t"].reduce((best, candidate) =>
    firstLine.split(candidate).length > firstLine.split(best).length ? candidate : best
  );
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"' && field === "") {
      quoted = true;
    } else if (char === separator) {
      row.push(field.trim());
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") i += 1;
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }
  return rows;
}

/** What a file is of, so the sentences that refuse it speak of the right people ("students", "teachers"), and how many rows it may hold. */
export interface SheetKind {
  /** In the plural: "students". */
  noun: string;
  /** Titles a row of column titles may be made of, for the sentence that says none was found. */
  titleExamples: string;
  maxRows: number;
  /**
   * For a register of people (students): how a column title is told, so that the row of titles is found under a title block, repeated
   * titles and counting lines are left out, and every sheet of a workbook that holds people is read (a school often keeps one a class).
   */
  people?: { name: RegExp; detail: RegExp; classTitle: RegExp };
}

const STUDENTS: SheetKind = {
  noun: "students",
  titleExamples: "Name, Class, Date of Birth",
  maxRows: MAX_IMPORT_ROWS,
  people: {
    name: /name|^first$|^last$|^surname$|student|pupil|candidate|नाम/i,
    detail: /class|^std|standard|grade|d\.?o\.?b|birth|gender|sex|father|mother|mobile|phone|contact|section|कक्षा|जन्म|लिंग|पिता|माता|मोबाइल/i,
    classTitle: /class|^std\.?$|standard|^grade|कक्षा/i,
  },
};

type Row = { row: number; cells: string[] };

/** A column title is short: a long text is a note or an instruction. */
const MAX_TITLE = 40;
const isShort = (cell: string) => cell !== "" && cell.length <= MAX_TITLE;
const filledCount = (r: Row) => r.cells.filter((c) => c !== "").length;

/** How much a row looks like the titles of a register of people; 0 when it is not one (no name column, or nothing else known). */
function titleScore(r: Row, people: NonNullable<SheetKind["people"]>): number {
  const titles = r.cells.filter(isShort);
  const names = titles.filter((c) => people.name.test(c)).length;
  const details = titles.filter((c) => !people.name.test(c) && people.detail.test(c)).length;
  return names > 0 && details > 0 ? names + details : 0;
}

/**
 * The row that holds the column titles: among the first rows with at least three filled cells, the one that looks most like the titles
 * of a register (the first of equals), else the first of them.
 */
function headerOf(filled: Row[], kind: SheetKind): Row | undefined {
  const candidates = filled.slice(0, 15).filter((r) => filledCount(r) >= 3);
  const people = kind.people;
  if (!people) return filled.slice(0, 10).find((r) => filledCount(r) >= 3);
  const best = candidates.reduce<{ row?: Row; score: number }>((found, r) => (titleScore(r, people) > found.score ? { row: r, score: titleScore(r, people) } : found), { score: 0 });
  return best.row ?? candidates[0];
}

/** The rows under the titles that are people: not the titles repeated on a new page, not a line with only a serial number or a total. */
function peopleRows(filled: Row[], header: Row, kind: SheetKind): Row[] {
  const under = filled.filter((r) => r.row > header.row);
  if (!kind.people) return under;
  const written = (r: Row) => r.cells.join("\u0001").toLowerCase().replace(/\u0001+$/, "");
  const titles = written(header);
  return under.filter((r) => {
    if (written(r) === titles) return false;
    if (filledCount(r) > 1) return true;
    const only = r.cells.find((c) => c !== "")!;
    return !/^\d+\.?$/.test(only) && !/^(grand )?total\b/i.test(only);
  });
}

const titlesOf = (header: Row, width: number) => Array.from({ length: width }, (_, i) => (header.cells[i] ?? "").trim() || `Column ${columnLetter(i)}`);
const widthOf = (rows: Row[]) => Math.min(MAX_IMPORT_COLUMNS, Math.max(...rows.map((r) => r.cells.length)));

/** A sheet named as a class ("Class 5", "5-A", "VI", "Nursery", "11 Science"): what its students are in when it has no Class column. */
const CLASS_SHEET = /^\s*(class|std\.?|standard|grade)?[\s._-]*(\d{1,2}\s?(st|nd|rd|th)?|xii|xi|x|ix|viii|vii|vi|iv|v|iii|ii|i|pre[\s-]?nursery|nursery|nur|l\.?k\.?g\.?|u\.?k\.?g\.?|kg[\s-]?(1|2|i|ii)?)(?![a-z0-9])[\s_-]*([a-z](?![a-z]))?[\s_-]*(\(?(science|commerce|arts|maths|biology|humanities|agriculture|home science)[a-z +]*\)?)?\s*$/i;

/** The other sheets of the school's own sample file: lists to pick from, never students. */
const OWN_LISTS = new Set(["Classes", "Lists", "How to fill"]);

/** One sheet that holds people: its titles and rows, with the sheet's name as the class when it says one and the sheet has no column. */
interface PeopleSheet {
  name: string;
  headerRow: number;
  titles: string[];
  rows: Row[];
  /** The class every row takes from the sheet's name; null when the sheet has its own Class column or its name is no class. */
  classFromName: string | null;
}

function peopleSheet(name: string, all: Row[], kind: SheetKind): PeopleSheet | null {
  const filled = all.filter((r) => r.cells.some((c) => c !== ""));
  const header = headerOf(filled, kind);
  // A sheet named as a class is its class's students, whatever its titles are called (the screen asks what a column is).
  if (!header || !kind.people || (titleScore(header, kind.people) === 0 && !CLASS_SHEET.test(name))) return null;
  const rows = peopleRows(filled, header, kind);
  const titles = titlesOf(header, widthOf([header, ...rows]));
  const hasClass = titles.some((t) => kind.people!.classTitle.test(t));
  return { name, headerRow: header.row, titles, rows, classFromName: !hasClass && CLASS_SHEET.test(name) ? name.trim() : null };
}

/**
 * The usual details under the different titles sheets give them ("DOB" and "Date of Birth"; "Mobile No" and "Father's Mobile"), so they
 * fall in one column when sheets are put together. The first that fits wins; a title that fits none is matched by its own letters.
 */
const SAME_DETAIL: [string, RegExp, RegExp?][] = [
  ["dob", /d\.?\s?o\.?\s?b\b|birth|\u091c\u0928\u094d\u092e/i],
  ["gender", /gender|^sex$|^m\s?\/\s?f$|boy|\u0932\u093f\u0902\u0917/i],
  ["mothermobile", /(mother|\u092e\u093e\u0924\u093e).*(mobile|phone|contact|mob\b|\u092e\u094b\u092c\u093e\u0907\u0932)/i],
  ["guardianmobile", /(guardian|\u0905\u092d\u093f\u092d\u093e\u0935\u0915).*(mobile|phone|contact|mob\b|\u092e\u094b\u092c\u093e\u0907\u0932)/i],
  ["mobile", /mobile|phone|contact|mob\b|\u092e\u094b\u092c\u093e\u0907\u0932/i, /emergency|whats|alternate|mother|guardian/i],
  ["mothername", /mother|\u092e\u093e\u0924\u093e/i, /occupation|profession|email|mobile|phone|contact/i],
  ["fathername", /father|\u092a\u093f\u0924\u093e|^parent[\w'/ ]*name$/i, /occupation|profession|email|mobile|phone|contact/i],
  ["firstname", /^first( ?name)?$/i],
  ["lastname", /^(last( ?name)?|surname)$/i],
  ["section", /^sec(tion)?\.?$|^div(ision)?\.?$|\u0938\u0947\u0915\u094d\u0936\u0928|\u0905\u0928\u0941\u092d\u093e\u0917/i],
  ["class", /^(current )?(class|std\.?|standard|grade)( name)?$|^\u0915\u0915\u094d\u0937\u093e$/i],
  ["studentname", /^((name of (the )?(student|pupil|candidate|child))|((student|pupil|candidate|child)('?s)? )?(full )?name|\u091b\u093e\u0924\u094d\u0930 \u0915\u093e \u0928\u093e\u092e|\u0935\u093f\u0926\u094d\u092f\u093e\u0930\u094d\u0925\u0940 \u0915\u093e \u0928\u093e\u092e|\u0928\u093e\u092e)$/i],
];
const titleKey = (title: string) => {
  const plain = title.replace(/\*/g, "").trim();
  const known = SAME_DETAIL.find(([, is, not]) => is.test(plain) && !not?.test(plain));
  return known?.[0] ?? (plain.toLowerCase().replace(/[^a-z0-9\u0900-\u097f]/g, "") || plain);
};

/**
 * Several sheets of people as one table: the columns are every sheet's, matched by their titles, after a "Sheet" column that says where
 * a row came from. Row numbers go on from sheet to sheet, so each row has its own.
 */
function merged(sheets: PeopleSheet[], kind: SheetKind): { headers: string[]; rows: Row[] } {
  const headers = ["Sheet"];
  const keys = ["sheet\u0001"];
  const columnOf = (title: string, taken: Set<number>) => {
    const found = keys.findIndex((key, i) => key === titleKey(title) && !taken.has(i));
    if (found >= 0) return found;
    keys.push(titleKey(title));
    return headers.push(title) - 1;
  };
  // Some sheets keep the whole name in one column and others a first and a last name: those are put together into the one column, so
  // no sheet's names are left in a column of their own.
  const wholeTitle = sheets.flatMap((sheet) => sheet.titles).find((t) => titleKey(t) === "studentname");
  const wholeNames = (sheet: PeopleSheet): PeopleSheet => {
    const first = sheet.titles.findIndex((t) => titleKey(t) === "firstname");
    if (!wholeTitle || first < 0 || sheet.titles.some((t) => titleKey(t) === "studentname")) return sheet;
    const last = sheet.titles.findIndex((t) => titleKey(t) === "lastname");
    const withoutLast = <T>(list: T[]) => list.filter((_, i) => i !== last);
    return {
      ...sheet,
      titles: withoutLast(sheet.titles.map((t, i) => (i === first ? wholeTitle : t))),
      rows: sheet.rows.map((r) => {
        const name = `${r.cells[first] ?? ""} ${last < 0 ? "" : (r.cells[last] ?? "")}`.trim();
        return { row: r.row, cells: withoutLast(sheet.titles.map((_, i) => (i === first ? name : (r.cells[i] ?? "")))) };
      }),
    };
  };
  let offset = 0;
  const placed: { row: number; values: Map<number, string> }[] = [];
  for (const sheet of sheets.map(wholeNames)) {
    const taken = new Set<number>();
    const columns = sheet.titles.map((title) => {
      const column = columnOf(title, taken);
      taken.add(column);
      return column;
    });
    let classColumn: number | null = null;
    if (sheet.classFromName) {
      const known = headers.findIndex((h, i) => i > 0 && kind.people!.classTitle.test(h) && !taken.has(i));
      classColumn = known >= 0 ? known : columnOf("Class", taken);
    }
    for (const r of sheet.rows) {
      const values = new Map<number, string>([[0, sheet.name]]);
      columns.forEach((column, i) => values.set(column, r.cells[i] ?? ""));
      if (classColumn !== null) values.set(classColumn, sheet.classFromName!);
      placed.push({ row: offset + r.row, values });
    }
    offset += Math.max(sheet.headerRow, ...sheet.rows.map((r) => r.row));
  }
  const width = Math.min(MAX_IMPORT_COLUMNS, headers.length);
  return { headers: headers.slice(0, width), rows: placed.map((p) => ({ row: p.row, cells: Array.from({ length: width }, (_, i) => p.values.get(i) ?? "") })) };
}

/**
 * The text of a CSV file in whichever way it was saved: UTF-8, UTF-16 ("Unicode text" of Excel), or Windows' own letters (Excel's
 * plain CSV), so a name keeps its letters.
 */
function decodeText(buffer: Buffer): string {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return new TextDecoder("utf-16le").decode(buffer);
  if (buffer[0] === 0xfe && buffer[1] === 0xff) return new TextDecoder("utf-16be").decode(buffer);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("windows-1252").decode(buffer);
  }
}

/** The rows of every visible worksheet of an .xlsx file, as text, with their row numbers. Cells of a merged block count once. */
async function xlsxSheets(buffer: Buffer, noun: string): Promise<{ sheetName: string; rows: Row[] }[]> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  } catch {
    throw invalid("This file could not be read as an Excel file. Save it again as .xlsx (or .csv) and upload it.", "IMPORT_FILE_UNREADABLE");
  }
  const visible = workbook.worksheets.filter((ws) => ws.state !== "hidden" && ws.rowCount > 0);
  const sheets = visible.length > 0 ? visible : workbook.worksheets.slice(0, 1);
  if (sheets.length === 0) throw invalid(`The file has no sheet with ${noun} in it.`, "IMPORT_EMPTY");
  return sheets.map((sheet) => {
    const rows: Row[] = [];
    sheet.eachRow({ includeEmpty: false }, (excelRow, rowNumber) => {
      const cells: string[] = [];
      excelRow.eachCell({ includeEmpty: true }, (cell, column) => {
        if (column > MAX_IMPORT_COLUMNS) return;
        // A cell inside a merged block repeats its first cell's value: it is read once, from the first cell.
        cells[column - 1] = cell.type === ExcelJS.ValueType.Merge ? "" : cellText(cell.value);
      });
      rows.push({ row: rowNumber, cells: Array.from(cells, (c) => c ?? "") });
    });
    return { sheetName: sheet.name, rows };
  });
}

/**
 * Reads an uploaded people file (.xlsx or .csv) into column titles and rows of text. The title row is found near the top (see
 * headerOf), so a title line above it ("Sunrise School, students 2026") or the template's instruction line is passed over. Empty rows
 * are left out. A workbook is read from its first sheet; a register of students also from every other sheet that holds students, and a
 * sheet named as a class gives that class to its rows. The file is only read, never kept. `kind` says whose file it is (the sentences
 * that refuse it, and how many rows it may hold).
 */
export async function readSheet(fileName: string, buffer: Buffer, kind: SheetKind): Promise<ReadSheet> {
  const lower = fileName.toLowerCase();
  let sheets: { sheetName: string; rows: Row[] }[];
  if (lower.endsWith(".csv")) {
    sheets = [{ sheetName: "Sheet 1", rows: parseCsv(decodeText(buffer)).map((cells, index) => ({ row: index + 1, cells: cells.slice(0, MAX_IMPORT_COLUMNS) })) }];
  } else if (lower.endsWith(".xlsx")) {
    sheets = await xlsxSheets(buffer, kind.noun);
  } else {
    throw invalid("Upload an Excel file (.xlsx) or a .csv file. An old .xls file: open it in Excel and save it as .xlsx.", "IMPORT_FILE_TYPE");
  }

  const found = lower.endsWith(".xlsx") ? sheets.map((sheet) => peopleSheet(sheet.sheetName, sheet.rows, kind)).filter((p): p is PeopleSheet => !!p && p.rows.length > 0) : [];
  let sheetName: string;
  let headerRow: number;
  let headers: string[];
  let rows: Row[];
  let skippedSheets: string[] = [];
  if (found.length > 1 || (found.length === 1 && found[0].classFromName)) {
    ({ headers, rows } = merged(found, kind));
    skippedSheets = sheets
      .filter((sheet) => !found.some((p) => p.name === sheet.sheetName) && !OWN_LISTS.has(sheet.sheetName) && sheet.rows.filter((r) => filledCount(r) >= 3).length > 1)
      .map((sheet) => sheet.sheetName);
    sheetName = found.map((p) => p.name).join(", ");
    headerRow = found[0].headerRow;
  } else {
    // One sheet of people (or none known as one): that sheet, as it is.
    const chosen = found.length === 1 ? sheets.find((sheet) => sheet.sheetName === found[0].name)! : sheets[0];
    const filled = chosen.rows.filter((r) => r.cells.some((c) => c !== ""));
    const header = headerOf(filled, kind);
    if (!header) {
      throw invalid(`No row of column titles was found (a row near the top with at least three titles, such as ${kind.titleExamples}).`, "IMPORT_NO_HEADER");
    }
    const width = widthOf(filled);
    headers = titlesOf(header, width);
    rows = peopleRows(filled, header, kind).map((r) => ({ row: r.row, cells: Array.from({ length: width }, (_, i) => r.cells[i] ?? "") }));
    sheetName = chosen.sheetName;
    headerRow = header.row;
  }

  if (rows.length === 0) throw invalid(`The file has column titles but no ${kind.noun} under them.`, "IMPORT_EMPTY");
  if (rows.length > kind.maxRows) {
    throw invalid(`The file has ${rows.length} ${kind.noun}. Upload up to ${kind.maxRows} at a time: split it into smaller files.`, "IMPORT_TOO_MANY_ROWS");
  }
  return { fileName, sheetName, headerRow, headers, rows, ...(skippedSheets.length > 0 ? { skippedSheets } : {}) };
}

/** An uploaded students file (see readSheet). */
export const readStudentSheet = (fileName: string, buffer: Buffer): Promise<ReadSheet> => readSheet(fileName, buffer, STUDENTS);
