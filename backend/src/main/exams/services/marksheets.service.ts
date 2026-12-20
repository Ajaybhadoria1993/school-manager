import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import type { Caller } from "../../classroom/services/leave.service";
import { gradeOf } from "../../documents/constants";
import { ReportRemark } from "../../documents/models/ReportRemark";
import { DocumentsService, type ReportCardDto } from "../../documents/services/documents.service";
import { MarksheetService } from "../../documents/services/marksheet.service";
import { DocumentSettingsService } from "../../documents/services/settings.service";
import { Student } from "../../students/models/Student";
import { Subject } from "../../subjects/models/Subject";
import { nameKeyOf } from "../../tenants/services/tenantFactory";
import { resolveUnit, shownName } from "../../timetable/services/unit";
import { Exam } from "../models/Exam";
import { ExamMark, type IExamMark } from "../models/ExamMark";
import { ExamPaper, type IExamPaper } from "../models/ExamPaper";
import { asId } from "./dto";
import { columnOfExam } from "./marksLines";
import { PublishService } from "./publish.service";

type Template = Awaited<ReturnType<typeof MarksheetService.get>>["templates"][number];
type Box = Template["subjects"][number]["parts"][number]["cells"][number];

const round = (n: number) => Math.round(n * 100) / 100;
const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);
const sameOf = (numbers: number[]) => (numbers.length > 0 && numbers.every((n) => n === numbers[0]) ? numbers[0] : null);
const percentOf = (got: number, outOf: number) => (outOf ? `${round((got / outOf) * 100)}%` : "");
const divisionOf = (percent: number) => (percent >= 60 ? "First" : percent >= 45 ? "Second" : percent >= 33 ? "Third" : "-");
const dayShown = (day: string | null) => (day ? new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "");

/** One box of the sheet for a child: what is printed in it, and what it counts (null: nothing to add up). */
interface Cell {
  text: string;
  got: number | null;
  outOf: number | null;
}
const EMPTY: Cell = { text: "", got: null, outOf: null };

interface SheetLine {
  subject: string;
  part: string;
  boxes: Box[];
  /** The line's place among its subject's lines. */
  index: number;
  siblings: Box[][];
}

/**
 * What one child has on one line under one exam. Marks given line by line go to the line of their name; marks of a whole subject go to its first
 * line, out of what they were given out of.
 */
function cellFor(line: SheetLine, column: number, rows: { row: IExamMark; paper: IExamPaper }[], commonMax: number | null, grade: (percent: number) => string): Cell {
  const box = line.boxes[column];
  if (box === null || box === undefined) return { ...EMPTY, text: "-" };
  if (rows.length === 0) return EMPTY;
  if (rows.every((r) => r.row.absent)) return { text: "AB", got: typeof box === "number" ? 0 : null, outOf: typeof box === "number" ? box : null };

  const key = nameKeyOf(line.part);
  const parts = rows.flatMap((r) => (r.row.parts ?? []).filter((p) => nameKeyOf(p.name) === key));
  if (rows.some((r) => (r.row.parts?.length ?? 0) > 0)) {
    const part = parts[0];
    if (!part) return EMPTY;
    if (part.max === null || box === "grade") return { text: part.grade ?? (part.marks === null ? "" : String(part.marks)), got: null, outOf: null };
    const got = part.marks ?? 0;
    return { text: part.grade ?? (part.max === commonMax ? String(got) : `${got}/${part.max}`), got, outOf: part.max };
  }

  // Marks of the whole subject: on the first of its lines this exam has, "-" on the others.
  const first = line.siblings.findIndex((boxes) => boxes[column] !== null && boxes[column] !== undefined);
  if (line.index !== first) return { ...EMPTY, text: "-" };
  const counted = rows.filter((r) => !r.row.absent && r.row.marks !== null && (r.row.outOf ?? r.paper.maxMarks));
  if (counted.length === 0) return EMPTY;
  const got = sum(counted.map((r) => r.row.marks!));
  const outOf = sum(counted.map((r) => r.row.outOf ?? r.paper.maxMarks!));
  const given = counted.length === 1 ? (counted[0].row.grade ?? null) : null;
  if (box === "grade") return { text: given ?? grade(Math.round((got / outOf) * 100)), got: null, outOf: null };
  return { text: given ?? (outOf === commonMax ? String(got) : `${got}/${outOf}`), got, outOf };
}

/**
 * The marksheets of a class (section) on the school's template (2026-12-20, the owner: "class teacher aur admin preview dekhein"): each exam of the year
 * is the column that names it, each subject's marks the line of its name. For whoever may look at the class's report cards.
 */
export class MarksheetsService {
  static async ofClass(tenantId: string, caller: Caller, input: { classId: string; sectionId: string | null }) {
    const unit = await resolveUnit(tenantId, input.classId, input.sectionId);
    await PublishService.mayLook(tenantId, caller, unit);
    const school = asId(tenantId);
    const page = await MarksheetService.get(tenantId);
    const template = page.templates.find((t) => t.classIds.includes(unit.classId)) ?? page.templates.find((t) => t.classIds.length === 0);
    if (!template) throw ApiError.conflict("The school has not saved a marksheet template for this class yet.", "NO_TEMPLATE");

    const yearId = await AcademicYearService.activeYearId(school);
    const exams = yearId ? await Exam.find({ tenantId: school, academicYearId: yearId, inactiveAt: null }).select("name").lean() : [];
    /** The exam of each column; null: no exam of this year is that column. */
    const columnExam: (Types.ObjectId | null)[] = template.columns.map(() => null);
    for (const exam of exams) {
      const at = columnOfExam(template.columns, exam.name);
      if (at >= 0) columnExam[at] = exam._id;
    }
    const mapped = columnExam.filter((id): id is Types.ObjectId => !!id);
    if (mapped.length === 0) throw ApiError.conflict("No column of the template is an exam of this year. Choose each column's exam in Marksheet template.", "NO_EXAM_COLUMN");

    const cards = (await DocumentsService.reportCardsOfClass(tenantId, unit.classId, mapped[0].toString(), unit.sectionId ?? undefined)).items;
    const ids = cards.map((c) => asId(c.student.id));
    const [papers, marks, more, remarks, settings, label] = await Promise.all([
      ExamPaper.find({ inactiveAt: null, tenantId: school, examId: { $in: mapped }, classIds: asId(unit.classId) }).lean(),
      ExamMark.find({ tenantId: school, examId: { $in: mapped }, studentId: { $in: ids } }).lean(),
      Student.find({ tenantId: school, _id: { $in: ids } }).select("formNumber address").lean(),
      ReportRemark.find({ tenantId: school, examId: { $in: mapped }, studentId: { $in: ids } }).lean(),
      DocumentSettingsService.get(school),
      shownName(tenantId, unit),
    ]);
    const subjects = await Subject.find({ tenantId: school, _id: { $in: papers.map((p) => p.subjectId) } }).select("name").lean();
    const subjectName = new Map(subjects.map((s) => [s._id.toString(), s.name]));
    const moreOf = new Map(more.map((s) => [s._id.toString(), s]));
    const grade = (percent: number) => gradeOf(percent, settings.gradeBands);

    const lines: SheetLine[] = template.subjects.flatMap((s) =>
      s.parts.map((p, index) => ({ subject: s.name, part: p.name, boxes: p.cells, index, siblings: s.parts.map((x) => x.cells) }))
    );
    const numbered = lines.filter((l) => l.boxes.some((b) => typeof b === "number"));
    const graded = lines.filter((l) => !numbered.includes(l));
    const columns = template.columns.map((c, col) => ({ label: c.label, max: sameOf(numbered.map((l) => l.boxes[col]).filter((b): b is number => typeof b === "number")) }));
    const rowOutOf = numbered.map((l) => sum(l.boxes.filter((b): b is number => typeof b === "number")));
    const rowMax = sameOf(rowOutOf);
    // Subjects with a paper that the template has no line for: their marks are on no sheet, and the school is told.
    const onTemplate = new Set(template.subjects.map((s) => nameKeyOf(s.name)));
    const missing = [...new Set(subjects.map((s) => s.name).filter((n) => !onTemplate.has(nameKeyOf(n))))].sort();
    // Only exams with a result in this class are waited for: a sheet after the first term has that term's percentage.
    const begun = papers.filter((p) => onTemplate.has(nameKeyOf(subjectName.get(p.subjectId.toString()) ?? "")) && marks.some((m) => m.examId.equals(p.examId)));

    const sheets = cards.map((card) => {
      const mine = marks.filter((m) => m.studentId.toString() === card.student.id);
      const rowsOf = (line: SheetLine, column: number) => {
        const examId = columnExam[column];
        if (!examId) return [];
        return papers
          .filter((p) => p.examId.equals(examId) && nameKeyOf(subjectName.get(p.subjectId.toString()) ?? "") === nameKeyOf(line.subject))
          .flatMap((paper) => {
            const row = mine.find((m) => m.paperId.equals(paper._id));
            return row ? [{ row: row as IExamMark, paper: paper as IExamPaper }] : [];
          });
      };
      const cells = numbered.map((l) => template.columns.map((_, col) => cellFor(l, col, rowsOf(l, col), columns[col].max, grade)));
      const totals = columns.map((_, col) => {
        const counted = cells.map((row) => row[col]).filter((c) => c.got !== null);
        return { got: round(sum(counted.map((c) => c.got!))), outOf: sum(counted.map((c) => c.outOf!)) };
      });
      const complete = begun.length > 0 && begun.every((p) => mine.some((m) => m.paperId.equals(p._id) && (m.absent || m.marks !== null)));
      // Columns that count the same per cent are added together first ("20% of Term I + Mid Term").
      const counted = totals.map((t, col) => ({ ...t, label: template.columns[col].label, counts: template.columns[col].counts })).filter((t) => t.outOf > 0);
      const groups = [...new Set(counted.map((c) => c.counts))].map((counts) => {
        const same = counted.filter((c) => c.counts === counts);
        const got = sum(same.map((c) => c.got));
        const outOf = sum(same.map((c) => c.outOf));
        return { counts, labels: same.map((c) => c.label), got: round(got), outOf, countedGot: round((got * counts) / 100), countedOutOf: round((outOf * counts) / 100) };
      });
      const total = round(sum(groups.map((g) => g.countedGot)));
      const outOf = round(sum(groups.map((g) => g.countedOutOf)));
      const percent = complete && outOf > 0 ? round((total / outOf) * 100) : null;
      const grandGot = round(sum(totals.map((t) => t.got)));
      const grandOutOf = sum(totals.map((t) => t.outOf));
      return {
        card,
        percent,
        sheet: {
          columns,
          rowMax,
          lines: numbered.map((l, i) => {
            const got = cells[i].filter((c) => c.got !== null);
            const added = round(sum(got.map((c) => c.got!)));
            return { label: [l.subject, l.part].filter(Boolean).join(" "), cells: cells[i].map((c) => c.text), total: got.length === 0 ? "" : rowMax === null ? `${added}/${rowOutOf[i]}` : String(added) };
          }),
          graded: graded.map((l) => ({
            label: [l.subject, l.part].filter(Boolean).join(" "),
            cells: template.columns.map((_, col) => cellFor(l, col, rowsOf(l, col), null, grade).text),
            total: "",
          })),
          totalRow: totals.map((t) => (t.outOf > 0 ? String(t.got) : "")),
          percentages: totals.map((t) => percentOf(t.got, t.outOf)),
          grandTotal: grandOutOf > 0 ? String(grandGot) : "",
          grandPercentage: percentOf(grandGot, grandOutOf),
          groups,
          total: outOf > 0 ? String(total) : "",
          outOf,
          percent: percent === null ? "" : `${percent}%`,
        },
      };
    });

    const rankOf = (percent: number | null) => (percent === null || !settings.showRank ? "" : String(1 + sheets.filter((s) => s.percent !== null && s.percent > percent).length));
    const field = (card: ReportCardDto, key: string): string => {
      const s = card.student;
      const child = moreOf.get(s.id);
      const address = child?.address;
      const value: Record<string, string | null | undefined> = {
        name: s.name,
        fatherName: s.fatherName,
        motherName: s.motherName,
        className: s.className,
        section: s.sectionName,
        dateOfBirth: dayShown(s.dateOfBirth),
        rollNumber: s.rollNumber === null ? "" : String(s.rollNumber),
        admissionNumber: s.admissionNumber,
        formNumber: child?.formNumber,
        address: address ? [address.line1, address.line2, address.city].filter(Boolean).join(", ") : "",
      };
      return value[key] ?? "";
    };
    const marked = numbered.length > 0;
    const students = sheets.map(({ card, sheet, percent }) => {
      // The remark of the latest column that has one.
      const remark = [...mapped].reverse().map((id) => remarks.find((r) => r.examId.equals(id) && r.studentId.toString() === card.student.id)?.remark).find(Boolean);
      const worked: Record<string, string> = {
        percentage: sheet.percent,
        grade: percent === null ? "" : grade(percent),
        division: percent === null ? "" : divisionOf(percent),
        rank: rankOf(percent),
        attendance: card.attendance.percent === null ? "" : `${card.attendance.percent}%`,
        remark: remark ?? "",
      };
      return {
        id: card.student.id,
        name: card.student.name,
        rollNumber: card.student.rollNumber,
        fields: template.studentFields.map((f) => ({ label: f.label, value: field(card, f.key), size: f.size })),
        sheet,
        summary: template.summary.filter((l) => l.key !== "total" && (marked || (l.key !== "percentage" && l.key !== "division"))).map((l) => ({ label: l.label, value: worked[l.key] ?? "" })),
      };
    });
    return { label, school: page.school, letterhead: page.letterhead, boardLogo: page.boardLogo, template, missing, students };
  }
}
