import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import type { Caller } from "../../classroom/services/leave.service";
import { gradeOf } from "../../documents/constants";
import { defaultTemplateFor, MARKSHEET_LIMITS } from "../../documents/marksheet.constants";
import { ReportRemark } from "../../documents/models/ReportRemark";
import { DocumentsService, type ReportCardDto } from "../../documents/services/documents.service";
import { MarksheetService } from "../../documents/services/marksheet.service";
import { DocumentSettingsService } from "../../documents/services/settings.service";
import { Student } from "../../students/models/Student";
import { Subject } from "../../subjects/models/Subject";
import { onPaper, takersOf } from "../../subjects/services/choices";
import { nameKeyOf } from "../../tenants/services/tenantFactory";
import { resolveUnit, shownName } from "../../timetable/services/unit";
import { Exam } from "../models/Exam";
import { ExamMark, type IExamMark } from "../models/ExamMark";
import { ExamPaper, type IExamPaper } from "../models/ExamPaper";
import { asId } from "./dto";
import { columnOfExam } from "./marksLines";
import { linesOfPaper } from "./paperParts";
import { PublishService } from "./publish.service";

type Template = Awaited<ReturnType<typeof MarksheetService.get>>["templates"][number];
type Box = Template["subjects"][number]["parts"][number]["cells"][number];

const HEADING = 30; // the longest heading of a column (marksheet.schemas.ts)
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
  siblings: { name: string; boxes: Box[] }[];
}

const boxed = (box: Box | undefined) => box !== null && box !== undefined;

/** What a child's row is out of: what its lines add up to, else the row's own, else the paper's. */
const outOfRow = ({ row, paper }: { row: IExamMark; paper: IExamPaper }) => (row.parts?.length ? sum(row.parts.map((p) => p.max ?? 0)) : (row.outOf ?? paper.maxMarks ?? 0));

/**
 * What one child has on one line under one exam. Marks given line by line go to the line of their name; marks of a whole subject go to its first
 * line, out of what they were given out of. A mark that is entered is always printed: where the template no longer has a box for every line it was
 * given on, or has none for this subject in this exam, it goes on the first line as a whole.
 */
function cellFor(line: SheetLine, column: number, rows: { row: IExamMark; paper: IExamPaper }[], commonMax: number | null, grade: (percent: number) => string): Cell {
  const box = line.boxes[column];
  if (rows.length === 0) return boxed(box) ? EMPTY : { ...EMPTY, text: "-" };
  // The subject's lines this exam has; none at all, and there are marks: they go on the first line.
  const here = line.siblings.filter((s) => boxed(s.boxes[column]));
  const first = Math.max(0, line.siblings.findIndex((s) => boxed(s.boxes[column])));
  if (!boxed(box) && !(here.length === 0 && line.index === 0)) return { ...EMPTY, text: "-" };

  // Absent: said on every line; the paper's marks are counted once, so the child is out of the same as the others.
  if (rows.every((r) => r.row.absent)) {
    const outOf = sum(rows.map(outOfRow));
    return line.index === first && box !== "grade" && outOf > 0 ? { text: "AB", got: 0, outOf } : { text: "AB", got: null, outOf: null };
  }

  const parts = rows.flatMap((r) => r.row.parts ?? []);
  const named = new Set(here.map((s) => nameKeyOf(s.name)));
  if (parts.length > 0 && parts.every((p) => named.has(nameKeyOf(p.name)))) {
    const part = parts.find((p) => nameKeyOf(p.name) === nameKeyOf(line.part));
    if (!part) return EMPTY;
    if (part.max === null || box === "grade") return { text: part.grade ?? (part.marks === null ? "" : String(part.marks)), got: null, outOf: null };
    const got = part.marks ?? 0;
    return { text: part.grade ?? (part.max === commonMax ? String(got) : `${got}/${part.max}`), got, outOf: part.max };
  }

  // Marks of the whole subject: on the first of its lines this exam has, "-" on the others.
  if (line.index !== first) return { ...EMPTY, text: "-" };
  const counted = rows.filter((r) => !r.row.absent && r.row.marks !== null && outOfRow(r) > 0);
  // Lines that took grades only have no number to add up.
  if (counted.length === 0) return { ...EMPTY, text: parts.flatMap((p) => p.grade ?? []).join(", ") };
  const got = sum(counted.map((r) => r.row.marks!));
  const outOf = sum(counted.map(outOfRow));
  const given = counted.length === 1 ? (counted[0].row.grade ?? null) : null;
  if (box === "grade") return { text: given ?? grade(Math.round((got / outOf) * 100)), got: null, outOf: null };
  return { text: given ?? (outOf === commonMax ? String(got) : `${got}/${outOf}`), got, outOf };
}

/**
 * The marksheets of a class (section) on the school's template (2026-12-20, the owner: "class teacher aur admin preview dekhein"): each exam of the year
 * is the column that names it, each subject's marks the line of its name. For whoever may look at the class's report cards.
 */
/**
 * What a school with no saved template is drawn on: its exams that have papers for the class (by their first day) as columns, the subjects of those papers as lines,
 * every box what the paper is out of. See `defaultTemplateFor`.
 */
async function templateFromExams(school: Types.ObjectId, classId: string, exams: { _id: Types.ObjectId; name: string; startDate: Date }[]): Promise<Template> {
  const papers = exams.length === 0 ? [] : await ExamPaper.find({ inactiveAt: null, tenantId: school, examId: { $in: exams.map((e) => e._id) }, classIds: asId(classId) }).select("examId subjectId date maxMarks parts").lean();
  const columns = exams
    .filter((e) => papers.some((p) => p.examId.equals(e._id)))
    .sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime() || a.name.localeCompare(b.name))
    .slice(0, MARKSHEET_LIMITS.columns);
  const first = new Map<string, number>();
  for (const p of papers) {
    const id = p.subjectId.toString();
    const day = new Date(p.date).getTime();
    if (!first.has(id) || day < first.get(id)!) first.set(id, day);
  }
  const known = await Subject.find({ tenantId: school, _id: { $in: [...first.keys()].map(asId) } }).select("name").lean();
  const subjects = known.sort((a, b) => first.get(a._id.toString())! - first.get(b._id.toString())! || a.name.localeCompare(b.name));
  return defaultTemplateFor(
    columns.map((e) => (e.name.length <= HEADING ? { label: e.name, exam: null } : { label: e.name.slice(0, HEADING), exam: e.name })),
    subjects.map((s) => {
      /** The subject's paper in each column (a class has one paper of a subject in an exam); null: none. */
      const inColumn = columns.map((e) => papers.find((p) => p.examId.equals(e._id) && p.subjectId.equals(s._id)) ?? null);
      // The lines its papers were split into, by name, in the order they first come; a subject no paper splits is one line.
      const names: string[] = [];
      for (const paper of inColumn) {
        for (const part of linesOfPaper(paper ?? {})) if (!names.some((n) => nameKeyOf(n) === nameKeyOf(part.name))) names.push(part.name);
      }
      if (names.length === 0) return { name: s.name, lines: [{ name: "", boxes: inColumn.map((p) => (p ? (p.maxMarks ?? 100) : null)) }] };
      return {
        name: s.name,
        lines: names.slice(0, MARKSHEET_LIMITS.parts).map((name, at) => ({
          name,
          boxes: inColumn.map((p): Box | null => {
            if (!p) return null;
            const own = linesOfPaper(p);
            // An exam that does not split the paper keeps it whole, on the first line.
            if (own.length === 0) return at === 0 ? (p.maxMarks ?? 100) : null;
            const part = own.find((x) => nameKeyOf(x.name) === nameKeyOf(name));
            return part ? (part.max === null ? "grade" : part.max) : null;
          }),
        })),
      };
    })
  ) as unknown as Template;
}

export class MarksheetsService {
  static async ofClass(tenantId: string, caller: Caller, input: { classId: string; sectionId: string | null }) {
    const unit = await resolveUnit(tenantId, input.classId, input.sectionId);
    await PublishService.mayLook(tenantId, caller, unit);
    const school = asId(tenantId);
    const page = await MarksheetService.get(tenantId);
    // A school that has saved no template at all is on the one the Marksheet template page shows until it does. A school that has saved some, but none for this
    // class, is told so: drawing the default for it would print its real subjects as "missing".
    const saved = page.templates.find((t) => t.classIds.includes(unit.classId)) ?? page.templates.find((t) => t.classIds.length === 0);
    if (!saved && page.templates.length > 0) throw ApiError.conflict("No marksheet template covers this class. Choose one in Settings > Marksheet template.", "NO_TEMPLATE");

    const yearId = await AcademicYearService.activeYearId(school);
    const exams = yearId ? await Exam.find({ tenantId: school, academicYearId: yearId, inactiveAt: null }).select("name startDate").lean() : [];
    // No saved template: the default's columns and lines are the class's own exams and subjects, so no spelling can miss its column or line.
    const template: Template = saved ?? (await templateFromExams(school, unit.classId, exams));
    /** The exam of each column; null: no exam of this year is that column. */
    const columnExam: (Types.ObjectId | null)[] = template.columns.map(() => null);
    for (const exam of exams) {
      const at = columnOfExam(template.columns, exam.name);
      if (at >= 0) columnExam[at] = exam._id;
    }
    const mapped = columnExam.filter((id): id is Types.ObjectId => !!id);
    // No saved template and no exam paper for this class: the marksheet is built from the exam timetable, so it has to be made first.
    if (mapped.length === 0 && !saved) throw ApiError.conflict("This class has no exam timetable yet. The marksheet is made from it: add the exam and its papers for this class first.", "NO_EXAM_COLUMN");
    if (mapped.length === 0) throw ApiError.conflict("No column of the template is an exam of this year. Choose each column's exam in Settings > Marksheet template, or press Fill from exam timetable there.", "NO_EXAM_COLUMN");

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

    // Each child's sheet has only the subjects they take; a line of a subject they do not take is left out unless marks of theirs are on it.
    const takers = yearId ? await takersOf(school, yearId, ids) : null;
    const taught = await Subject.find({ tenantId: school }).select("name").lean();
    const subjectIdsOf = new Map<string, string[]>();
    for (const s of taught) subjectIdsOf.set(nameKeyOf(s.name), [...(subjectIdsOf.get(nameKeyOf(s.name)) ?? []), s._id.toString()]);

    const lines: SheetLine[] = template.subjects.flatMap((s) =>
      s.parts.map((p, index) => ({ subject: s.name, part: p.name, boxes: p.cells, index, siblings: s.parts.map((x) => ({ name: x.name, boxes: x.cells })) }))
    );
    // Lines of grades only follow the total. Every other line is added up, also one with no box at all: marks on it are still marks.
    const graded = lines.filter((l) => l.boxes.includes("grade") && !l.boxes.some((b) => typeof b === "number"));
    const numbered = lines.filter((l) => !graded.includes(l));
    // Subjects with a paper that the template has no line for: their marks are on no sheet, and the school is told.
    const onTemplate = new Set(template.subjects.map((s) => nameKeyOf(s.name)));
    const missing = [...new Set(subjects.map((s) => s.name).filter((n) => !onTemplate.has(nameKeyOf(n))))].sort();
    // Exams with marks in this class that no column takes: named too.
    const others = exams.filter((e) => !mapped.some((id) => id.equals(e._id)));
    const written = new Set((await ExamMark.distinct("examId", { tenantId: school, examId: { $in: others.map((e) => e._id) }, studentId: { $in: ids } })).map(String));
    const unplaced = others.filter((e) => written.has(e._id.toString())).map((e) => e.name).sort();
    // Only exams with a result in this class are waited for: a sheet after the first term has that term's percentage.
    const begun = papers.filter((p) => onTemplate.has(nameKeyOf(subjectName.get(p.subjectId.toString()) ?? "")) && marks.some((m) => m.examId.equals(p.examId)));

    const subjectOfPaper = new Map(papers.map((p) => [p._id.toString(), p.subjectId.toString()]));
    const sheets = cards.map((card) => {
      const id = card.student.id;
      const takes = (subjectId: string) => !takers || takers.takes(id, subjectId);
      // An absence in a subject the child does not take counts for nothing.
      const mine = marks.filter((m) => m.studentId.toString() === id && (!takers || onPaper(takers, id, subjectOfPaper.get(m.paperId.toString()) ?? "", m)));
      /** A line of no subject of the school ("Discipline") is everyone's. */
      const theirs = (line: SheetLine) => {
        const ids = subjectIdsOf.get(nameKeyOf(line.subject));
        return !ids || ids.some(takes) || mine.some((m) => ids.includes(subjectOfPaper.get(m.paperId.toString()) ?? ""));
      };
      const shown = numbered.filter(theirs);
      const columns = template.columns.map((c, col) => ({ label: c.label, max: sameOf(shown.map((l) => l.boxes[col]).filter((b): b is number => typeof b === "number")) }));
      const rowOutOf = shown.map((l) => sum(l.boxes.filter((b): b is number => typeof b === "number")));
      const rowMax = sameOf(rowOutOf.filter((n) => n > 0));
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
      const cells = shown.map((l) => template.columns.map((_, col) => cellFor(l, col, rowsOf(l, col), columns[col].max, grade)));
      const totals = columns.map((_, col) => {
        const counted = cells.map((row) => row[col]).filter((c) => c.got !== null);
        return { got: round(sum(counted.map((c) => c.got!))), outOf: sum(counted.map((c) => c.outOf!)) };
      });
      const waited = begun.filter((p) => takes(p.subjectId.toString()));
      const complete = waited.length > 0 && waited.every((p) => mine.some((m) => m.paperId.equals(p._id) && (m.absent || m.marks !== null)));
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
          lines: shown.map((l, i) => {
            const got = cells[i].filter((c) => c.got !== null);
            const added = round(sum(got.map((c) => c.got!)));
            return { label: [l.subject, l.part].filter(Boolean).join(" "), cells: cells[i].map((c) => c.text), total: got.length === 0 ? "" : rowMax === null && rowOutOf[i] > 0 ? `${added}/${rowOutOf[i]}` : String(added) };
          }),
          graded: graded.filter(theirs).map((l) => ({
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
    return { label, school: page.school, letterhead: page.letterhead, boardLogo: page.boardLogo, template, missing, unplaced, students };
  }
}
