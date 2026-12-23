import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { MAX_LOGO_SIDE, tooBigToDraw } from "../../../utils/pdf/logo";
import { NOT_INACTIVE } from "../../academics/models/status";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { EXAM_TYPE_INFO } from "../../exams/constants";
import { Exam } from "../../exams/models/Exam";
import { ExamPaper } from "../../exams/models/ExamPaper";
import { linesOfPaper } from "../../exams/services/paperParts";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { isDuplicateKey } from "../../academics/services/shared";
import { pictureType } from "../../onboarding/services/onboarding.service";
import { deleteFileRecords, fileBytes, putRecordFile } from "../../storage/storedFiles";
import { Allotment } from "../../subjects/models/Allotment";
import { Subject } from "../../subjects/models/Subject";
import { Tenant } from "../../tenants/models/Tenant";
import { nameKeyOf } from "../../tenants/services/tenantFactory";
import { DEFAULT_LETTERHEAD, MARKSHEET_LIMITS } from "../marksheet.constants";
import { MarksheetLetterhead } from "../models/MarksheetLetterhead";
import { MarksheetLogo } from "../models/MarksheetLogo";
import { MarksheetTemplate, type IMarksheetTemplate } from "../models/MarksheetTemplate";
import type { MarksheetLetterheadInput, MarksheetTemplateInput } from "../schemas/marksheet.schemas";
import { DocumentsService } from "./documents.service";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(id.toString());
const NOT_FOUND = () => ApiError.notFound("Template not found", "MARKSHEET_NOT_FOUND");
const NAME_TAKEN = () =>
  ApiError.conflict("Another template has this name.", "MARKSHEET_NAME_TAKEN", [{ path: "name", message: "Another template has this name" }]);

const dto = (t: IMarksheetTemplate) => ({
  id: t._id.toString(),
  name: t.name,
  classIds: t.classIds.map(String),
  studentFields: t.studentFields.map((f) => ({ key: f.key, label: f.label, size: f.size ?? "half" })),
  columns: t.columns.map((c) => ({ label: c.label, counts: c.counts, exam: c.exam || null })),
  subjects: t.subjects.map((s) => ({ name: s.name, parts: s.parts.map((p) => ({ name: p.name, cells: [...p.cells] })) })),
  summary: t.summary.map((l) => ({ key: l.key, label: l.label })),
  tableTitle: t.tableTitle ?? null,
  totalColumn: t.totalColumn ?? null,
  totalRow: t.totalRow ?? null,
  percentageRow: t.percentageRow ?? null,
  summaryPairs: !!t.summaryPairs,
});

export class MarksheetService {
  /** Everything the Marksheet template page shows, in one read. */
  static async get(tenantId: string) {
    const school = asId(tenantId);
    const [header, tenant, letterhead, templates, classes, subjects, academicYearId] = await Promise.all([
      DocumentsService.header(school),
      Tenant.findById(school).select("profile.udiseCode").lean(),
      MarksheetLetterhead.findOne({ tenantId: school }).lean(),
      MarksheetTemplate.find({ tenantId: school }).sort({ nameKey: 1 }).lean(),
      SchoolClass.find({ tenantId: school, ...NOT_INACTIVE }).sort({ order: 1, nameKey: 1 }).select("name").lean(),
      Subject.find({ tenantId: school, isActive: true }).sort({ nameKey: 1 }).select("name").lean(),
      AcademicYearService.activeYearId(school),
    ]);
    // The names a column's "exam" box offers: this year's exams.
    const exams = academicYearId ? await Exam.find({ tenantId: school, academicYearId, inactiveAt: null }).sort({ startDate: 1 }).select("name type").lean() : [];
    const timetable = await MarksheetService.timetable(school, exams);
    const studied = academicYearId ? await Allotment.find({ tenantId: school, academicYearId }).sort({ position: 1 }).select("classId subjectId").lean() : [];
    const names = new Map(subjects.map((s) => [s._id.toString(), s.name]));
    const ofClass = (classId: string) => [...new Set(studied.filter((a) => a.classId.toString() === classId).map((a) => names.get(a.subjectId.toString())).filter((n): n is string => !!n))];
    const session = academicYearId ? ((await AcademicYear.findOne({ tenantId: school, _id: academicYearId }).select("name").lean())?.name ?? null) : null;
    const udise = tenant?.profile?.udiseCode;
    const topLine = [udise && `DISE CODE - ${udise}`, header.affiliationNumber && `${header.board ?? ""} AFF. CODE - ${header.affiliationNumber}`.trim()].filter(Boolean).join(", ");
    return {
      boardLogo: await MarksheetService.boardLogo(school),
      school: { session, name: header.name, address: header.address, email: header.email, phone: header.phone, topLine: topLine || null, logoUrl: header.logoUrl },
      letterhead: letterhead
        ? {
            layout: letterhead.layout ?? DEFAULT_LETTERHEAD.layout,
            color: letterhead.color ?? DEFAULT_LETTERHEAD.color,
            textSize: letterhead.textSize ?? DEFAULT_LETTERHEAD.textSize,
            title: letterhead.title ?? DEFAULT_LETTERHEAD.title,
            titleColor: letterhead.titleColor ?? null,
            showSession: !!letterhead.showSession,
            fieldStyle: letterhead.fieldStyle ?? DEFAULT_LETTERHEAD.fieldStyle,
            signaturesInTable: !!letterhead.signaturesInTable,
            watermarkLogo: !!letterhead.watermarkLogo,
            watermarkName: !!letterhead.watermarkName,
            name: letterhead.name ?? null,
            topLine: letterhead.topLine ?? null,
            address: letterhead.address ?? null,
            email: letterhead.email ?? null,
            phone: letterhead.phone ?? null,
            showLogo: letterhead.showLogo,
            signatures: [...letterhead.signatures],
            footerNote: letterhead.footerNote ?? null,
          }
        : { ...DEFAULT_LETTERHEAD, signatures: [...DEFAULT_LETTERHEAD.signatures] },
      templates: templates.map(dto),
      classes: classes.map((c) => ({ id: c._id.toString(), name: c.name, subjects: ofClass(c._id.toString()) })),
      subjects: subjects.map((s) => s.name),
      exams: exams.map((e) => e.name),
      timetable,
    };
  }

  /** This year's exams with their papers, class by class: what "Fill from exam timetable" reads. */
  private static async timetable(school: Types.ObjectId, exams: { _id: Types.ObjectId; name: string; type: keyof typeof EXAM_TYPE_INFO }[]) {
    if (exams.length === 0) return [];
    const papers = await ExamPaper.find({ tenantId: school, examId: { $in: exams.map((e) => e._id) }, inactiveAt: null }).sort({ date: 1, start: 1 }).select("examId classIds subjectId maxMarks parts").lean();
    const studied = await Subject.find({ tenantId: school, _id: { $in: papers.map((p) => p.subjectId) } }).select("name").lean();
    const names = new Map(studied.map((s) => [s._id.toString(), s.name]));
    return exams.map((e) => ({
      name: e.name,
      full: EXAM_TYPE_INFO[e.type]?.full ?? false,
      papers: papers
        .filter((p) => p.examId.equals(e._id) && names.has(p.subjectId.toString()))
        .flatMap((p) => p.classIds.map((classId) => ({ classId: classId.toString(), subject: names.get(p.subjectId.toString())!, maxMarks: p.maxMarks ?? null, parts: linesOfPaper(p) }))),
    }));
  }

  static async saveLetterhead(tenantId: string, input: MarksheetLetterheadInput) {
    const school = asId(tenantId);
    await MarksheetLetterhead.updateOne({ tenantId: school }, { $set: input, $setOnInsert: { tenantId: school } }, { upsert: true, runValidators: true });
    return input;
  }

  /** The second logo as a data address, inside the answers of those who may see it: no open address is needed. */
  private static async boardLogo(school: Types.ObjectId): Promise<string | null> {
    const logo = await MarksheetLogo.findOne({ tenantId: school }).select("data storageKey contentType").lean();
    return logo ? `data:${logo.contentType};base64,${(await fileBytes(logo.storageKey, logo.data)).toString("base64")}` : null;
  }

  static async saveLogo(tenantId: string, file: Buffer | undefined) {
    const school = asId(tenantId);
    const refuse = (message: string, code: string) => ApiError.badRequest(message, code, [{ path: "logo", message }]);
    if (!file || file.length === 0) throw refuse("Choose a picture for the logo.", "LOGO_MISSING");
    const contentType = pictureType(file);
    if (!contentType) throw refuse("The logo must be a PNG, JPG or WebP picture.", "LOGO_NOT_IMAGE");
    if (tooBigToDraw(file)) throw refuse(`The logo is too big in pixels. Use a picture up to ${MAX_LOGO_SIDE} x ${MAX_LOGO_SIDE}.`, "LOGO_TOO_BIG");
    await putRecordFile(MarksheetLogo, { tenantId: school }, "marksheet-logo", school, { data: file, contentType });
    return { boardLogo: await MarksheetService.boardLogo(school) };
  }

  static async removeLogo(tenantId: string) {
    await deleteFileRecords(MarksheetLogo, { tenantId: asId(tenantId) });
    return { boardLogo: null };
  }

  static async create(tenantId: string, input: MarksheetTemplateInput) {
    const school = asId(tenantId);
    if ((await MarksheetTemplate.countDocuments({ tenantId: school })) >= MARKSHEET_LIMITS.templates) {
      throw ApiError.conflict("That is too many templates. Remove one first.", "MARKSHEET_LIMIT");
    }
    await MarksheetService.assertClassesFree(school, input.classIds, null);
    try {
      const made = await MarksheetTemplate.create({ tenantId: school, nameKey: nameKeyOf(input.name), ...input });
      return dto(made.toObject());
    } catch (err) {
      if (isDuplicateKey(err)) throw NAME_TAKEN();
      throw err;
    }
  }

  static async update(tenantId: string, id: string, input: MarksheetTemplateInput) {
    const school = asId(tenantId);
    await MarksheetService.assertClassesFree(school, input.classIds, id);
    try {
      const saved = await MarksheetTemplate.findOneAndUpdate(
        { tenantId: school, _id: id },
        { $set: { ...input, nameKey: nameKeyOf(input.name) } },
        { new: true, runValidators: true }
      ).lean();
      if (!saved) throw NOT_FOUND();
      return dto(saved);
    } catch (err) {
      if (isDuplicateKey(err)) throw NAME_TAKEN();
      throw err;
    }
  }

  static async remove(tenantId: string, id: string) {
    const gone = await MarksheetTemplate.deleteOne({ tenantId: asId(tenantId), _id: id });
    if (gone.deletedCount === 0) throw NOT_FOUND();
    return { id };
  }

  static async exists(tenantId: string, id: string): Promise<void> {
    if (!(await MarksheetTemplate.exists({ tenantId: asId(tenantId), _id: id }))) throw NOT_FOUND();
  }

  /** Every class is this school's, and on no other template. */
  private static async assertClassesFree(school: Types.ObjectId, classIds: string[], keep: string | null): Promise<void> {
    if (classIds.length === 0) return;
    const classes = await SchoolClass.find({ tenantId: school, _id: { $in: classIds.map(asId) } }).select("name").lean();
    if (classes.length !== classIds.length) throw ApiError.notFound("Class not found", "CLASS_NOT_FOUND");
    const holder = await MarksheetTemplate.findOne({ tenantId: school, classIds: { $in: classIds.map(asId) }, ...(keep ? { _id: { $ne: asId(keep) } } : {}) })
      .select("name classIds")
      .lean();
    if (!holder) return;
    const taken = classes.find((c) => holder.classIds.some((id) => id.equals(c._id)));
    const message = `${taken?.name ?? "This class"} already uses "${holder.name}"`;
    throw ApiError.conflict(`${message}.`, "MARKSHEET_CLASS_TAKEN", [{ path: "classIds", message }]);
  }
}
