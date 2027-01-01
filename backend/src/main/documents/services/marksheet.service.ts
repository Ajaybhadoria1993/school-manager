import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { MAX_LOGO_SIDE, tooBigToDraw } from "../../../utils/pdf/logo";
import { NOT_INACTIVE } from "../../academics/models/status";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Exam } from "../../exams/models/Exam";
import { ExamPaper } from "../../exams/models/ExamPaper";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { pictureType } from "../../onboarding/services/onboarding.service";
import { deleteFileRecords, fileBytes, putRecordFile } from "../../storage/storedFiles";
import { Subject } from "../../subjects/models/Subject";
import { Tenant } from "../../tenants/models/Tenant";
import { DEFAULT_DESIGN, DEFAULT_LETTERHEAD } from "../marksheet.constants";
import { MarksheetLetterhead, type IMarksheetDesign } from "../models/MarksheetLetterhead";
import { MarksheetLogo } from "../models/MarksheetLogo";
import { MarksheetTemplate } from "../models/MarksheetTemplate";
import type { MarksheetLetterheadInput } from "../schemas/marksheet.schemas";
import { DocumentsService } from "./documents.service";
import { tableOf } from "./marksheetTable";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(id.toString());

/** The design alone, whatever record it was kept in. */
const designOf = (d: IMarksheetDesign): IMarksheetDesign => ({
  studentFields: d.studentFields.map((f) => ({ key: f.key, label: f.label, size: f.size ?? "half" })),
  summary: d.summary.map((l) => ({ key: l.key, label: l.label })),
  tableTitle: d.tableTitle ?? null,
  totalColumn: d.totalColumn ?? null,
  totalRow: d.totalRow ?? null,
  percentageRow: d.percentageRow ?? null,
  summaryPairs: !!d.summaryPairs,
});

export class MarksheetService {
  /** What every marksheet of the school is drawn on: its details, the look, the header and footer, and the lines around the marks. */
  static async design(tenantId: string) {
    const school = asId(tenantId);
    const [header, tenant, letterhead, academicYearId] = await Promise.all([
      DocumentsService.header(school),
      Tenant.findById(school).select("profile.udiseCode").lean(),
      MarksheetLetterhead.findOne({ tenantId: school }).lean(),
      AcademicYearService.activeYearId(school),
    ]);
    // A design made before 2027-01-01 is on one of the school's old templates: the one of every class, else the first.
    const old = letterhead?.design ? [] : await MarksheetTemplate.find({ tenantId: school }).sort({ nameKey: 1 }).lean();
    const design = letterhead?.design ?? old.find((t) => t.classIds.length === 0) ?? old[0] ?? DEFAULT_DESIGN;
    // No rank unless the school puts the line on its design itself (2027-01-01, the owner): the old templates all began with one.
    const summary = letterhead?.design ? design.summary : design.summary.filter((l) => l.key !== "rank");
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
      design: designOf({ ...design, summary }),
    };
  }

  /** Everything the Marksheet design page shows: the design, and each class's own marks table as its exam timetable makes it, to see it on. */
  static async get(tenantId: string) {
    const school = asId(tenantId);
    const [page, classes, academicYearId] = await Promise.all([
      MarksheetService.design(tenantId),
      SchoolClass.find({ tenantId: school, ...NOT_INACTIVE }).sort({ order: 1, nameKey: 1 }).select("name").lean(),
      AcademicYearService.activeYearId(school),
    ]);
    const exams = academicYearId ? await Exam.find({ tenantId: school, academicYearId, inactiveAt: null }).select("name type startDate counts").lean() : [];
    const papers = exams.length > 0 ? await ExamPaper.find({ tenantId: school, examId: { $in: exams.map((e) => e._id) }, inactiveAt: null }).select("examId classIds subjectId date start maxMarks parts gradeOnly").lean() : [];
    const studied = await Subject.find({ tenantId: school, _id: { $in: papers.map((p) => p.subjectId) } }).select("name").lean();
    const names = new Map(studied.map((s) => [s._id.toString(), s.name]));
    return {
      ...page,
      classes: classes.flatMap((c) => {
        const { columns, subjects } = tableOf(exams, papers.filter((p) => p.classIds.some((id) => id.equals(c._id))), names);
        return columns.length > 0 ? [{ id: c._id.toString(), name: c.name, columns, subjects }] : [];
      }),
    };
  }

  static async saveDesign(tenantId: string, input: MarksheetLetterheadInput) {
    const school = asId(tenantId);
    const { design, ...look } = input;
    await MarksheetLetterhead.updateOne({ tenantId: school }, { $set: { ...look, ...(design ? { design } : {}) }, $setOnInsert: { tenantId: school } }, { upsert: true, runValidators: true });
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
}
