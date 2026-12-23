/** The looks a marksheet can have (the web draws them: components/marksheet). */
export const MARKSHEET_LAYOUTS = ["classic", "modern", "compact", "frame", "stripe", "cream"] as const;
export const MARKSHEET_TEXT_SIZES = ["small", "medium", "large"] as const;
/** The child's lines the app can fill by itself; "custom" is a line of the school's own, left to be written. */
/** How wide a student field is on the sheet: a whole line, half of one, or only as wide as it needs. */
export const MARKSHEET_FIELD_SIZES = ["full", "half", "small"] as const;
/** The student's details on dotted lines, or each in a ruled box. */
export const MARKSHEET_FIELD_STYLES = ["lines", "boxes"] as const;
export const MARKSHEET_FIELD_KEYS = ["name", "fatherName", "motherName", "className", "section", "dateOfBirth", "rollNumber", "admissionNumber", "formNumber", "address", "custom"] as const;
export const MARKSHEET_SUMMARY_KEYS = ["total", "percentage", "grade", "division", "rank", "attendance", "result", "remark", "custom"] as const;

export const MARKSHEET_LIMITS = { templates: 30, classes: 200, studentFields: 20, columns: 12, subjects: 40, parts: 6, summary: 16, signatures: 6 } as const;

export const DEFAULT_LETTERHEAD = { layout: "classic" as const, color: "#1e2a6e", textSize: "medium" as const, title: "STUDENT PROGRESS REPORT CARD", titleColor: null, showSession: false, fieldStyle: "lines" as const, signaturesInTable: false, watermarkLogo: false, watermarkName: false, name: null, topLine: null, address: null, email: null, phone: null, showLogo: true, signatures: ["Principal Signature", "Class Teacher Signature"], footerNote: null };

type Box = number | "grade";
const TERMS: Box[] = [50, 100, 50, 100];
const TERM_GRADES: Box[] = ["grade", "grade", "grade", "grade"];
const subject = (name: string, cells: Box[], ...parts: string[]) => ({ name, parts: (parts.length ? parts : [""]).map((part) => ({ name: part, cells: [...cells] })) });

/**
 * The format a school begins with (2026-12-22, the owner: "default template le, no template kyu bole"): what the Marksheet template page shows until the
 * school has saved its own, and what a class's marksheet is drawn on meanwhile. The same as `MARKSHEET_DEFAULT` of the web app
 * (FrontEnd-React/src/constants/marksheet.ts); `marksheetDefault.test.ts` fails when the two differ.
 */
export const DEFAULT_TEMPLATE = {
  id: "default",
  name: "Term wise",
  classIds: [] as string[],
  studentFields: [
    { key: "name", label: "Student Name", size: "full" },
    { key: "fatherName", label: "Father's Name", size: "half" },
    { key: "motherName", label: "Mother's Name", size: "half" },
    { key: "className", label: "Class", size: "small" },
    { key: "section", label: "Section", size: "small" },
    { key: "dateOfBirth", label: "Date of Birth", size: "small" },
    { key: "rollNumber", label: "Roll No.", size: "small" },
    { key: "custom", label: "Reg. No.", size: "small" },
  ] as { key: (typeof MARKSHEET_FIELD_KEYS)[number]; label: string; size: (typeof MARKSHEET_FIELD_SIZES)[number] }[],
  columns: [
    { label: "TERM - I", counts: 20, exam: null },
    { label: "MID - TERM", counts: 20, exam: null },
    { label: "TERM - II", counts: 20, exam: null },
    { label: "ANNUAL EXAM", counts: 80, exam: null },
  ] as { label: string; counts: number; exam: string | null }[],
  subjects: [
    subject("English", TERMS, "Written", "Oral", "Rhymes"),
    subject("Hindi", TERMS, "Written", "Oral", "Rhymes"),
    subject("Math", TERMS, "Written", "Oral"),
    subject("EVS", TERMS, "Oral"),
    subject("PD", TERM_GRADES),
    subject("Drawing & SUPW", TERM_GRADES),
  ],
  summary: [
    { key: "total", label: "Total marks" },
    { key: "attendance", label: "Attendance %" },
    { key: "percentage", label: "Percentage" },
    { key: "division", label: "Division" },
    { key: "rank", label: "Rank" },
    { key: "result", label: "Promoted to" },
  ] as { key: (typeof MARKSHEET_SUMMARY_KEYS)[number]; label: string }[],
  tableTitle: null as string | null,
  totalColumn: null as string | null,
  totalRow: "Total" as string | null,
  percentageRow: null as string | null,
  summaryPairs: true,
};

/**
 * The default format built from the school's own exams (2026-12-22, the owner: "default template exam marksheet ke hisab se hi bane"): a school that has saved no
 * template is drawn on the default's look, summary and letterhead, but its **columns are the year's exams that have papers for the class** and its **lines are the
 * subjects of those papers**, in the school's own words, every box what the paper is out of (a subject with no paper in an exam has no box there). A subject is one
 * line, or (2026-12-23, the owner: "written, oral, rhymes ... sab dynamic") the lines its papers were split into in the exam timetable, in the order they come.
 * Each exam counts 100% towards the total, as "Fill from exam timetable" does. So no spelling of an exam or a subject can miss its column or line.
 */
export function defaultTemplateFor(
  columns: readonly { label: string; exam: string | null }[],
  subjects: readonly { name: string; lines: readonly { name: string; boxes: readonly (Box | null)[] }[] }[]
): typeof DEFAULT_TEMPLATE {
  return {
    ...DEFAULT_TEMPLATE,
    columns: columns.slice(0, MARKSHEET_LIMITS.columns).map((c) => ({ label: c.label, counts: 100, exam: c.exam })),
    subjects: subjects.slice(0, MARKSHEET_LIMITS.subjects).map((s) => ({
      name: s.name,
      parts: s.lines.slice(0, MARKSHEET_LIMITS.parts).map((l) => ({ name: l.name, cells: l.boxes.slice(0, MARKSHEET_LIMITS.columns) as Box[] })),
    })),
  } as unknown as typeof DEFAULT_TEMPLATE;
}
