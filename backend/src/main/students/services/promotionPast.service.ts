import ExcelJS from "exceljs";
import { Types } from "mongoose";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { sectionedName } from "../../academics/sectionName";
import type { PromotionOutcome } from "../constants";
import { PromotionBatch, type IPromotionBatch } from "../models/PromotionBatch";
import { PROMOTION_NOT_FOUND } from "./promotion.service";
import { toPromotionDto, type PromotionDto, type PromotionEntryDto } from "./promotionDto";
import type { SheetFile } from "./spreadsheet.service";

/** A list that is done, or one that was cancelled and can still be opened again. */
export interface PastPromotionDto {
  id: string;
  status: "applied" | "cancelled";
  fromYear: { id: string; name: string };
  toYear: { id: string; name: string };
  summary: PromotionDto["summary"];
  createdBy: { name: string; role: string };
  /** Who approved it; null for a list of students nobody had promoted when the year started, and for a cancelled one. */
  approvedBy: { name: string; role: string } | null;
  /** When it was carried out, or cancelled. */
  at: string;
}

const OUTCOMES: Record<PromotionOutcome, string> = { promote: "Promote", retain: "Stay", pending: "Pending", leave: "Leave" };
const thin = { style: "thin" as const, color: { argb: "FFBFBFBF" } };
const BORDER = { top: thin, left: thin, bottom: thin, right: thin };
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "year";
const placeName = (p: PromotionEntryDto["from"] | PromotionEntryDto["to"]) => (p ? sectionedName(p.className, p.sectionName, p.sectionCount) : "");

/** A sheet with its headings in the first row, which stays in sight, and the rows under them. */
function addSheet(workbook: ExcelJS.Workbook, name: string, columns: { heading: string; width: number }[], rows: (string | number)[][]) {
  const sheet = workbook.addWorksheet(name);
  sheet.columns = columns.map((c) => ({ width: c.width }));
  const header = sheet.addRow(columns.map((c) => c.heading));
  header.height = 20;
  header.eachCell((cell) => {
    cell.font = { bold: true };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD9E1F2" } };
    cell.border = BORDER;
    cell.alignment = { vertical: "middle" };
  });
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  for (const values of rows) {
    // Text stays text: an admission number (007) keeps every digit.
    sheet.addRow(values).eachCell((cell) => {
      if (typeof cell.value === "string") cell.numFmt = "@";
    });
  }
}

/** The promotion lists of the years before: what is kept of them, to look at and to download. */
export class PromotionPastService {
  /** The lists that were carried out, the newest first; and the cancelled ones that can still be opened again. */
  static async list(tenantId: string): Promise<PastPromotionDto[]> {
    const school = new Types.ObjectId(tenantId);
    const [batches, years, open] = await Promise.all([
      PromotionBatch.find({ tenantId: school, status: { $in: ["applied", "cancelled"] } })
        .sort({ createdAt: -1, _id: -1 })
        .select("academicYearId toAcademicYearId status createdBy decision appliedAt updatedAt entries.outcome")
        .lean(),
      AcademicYear.find({ tenantId: school }).select("name status").lean(),
      PromotionBatch.exists({ tenantId: school, openKey: "open" }),
    ]);
    const yearOf = new Map(years.map((y) => [y._id.toString(), y]));
    return batches.flatMap((b): PastPromotionDto[] => {
      const from = yearOf.get(b.academicYearId.toString());
      const to = yearOf.get(b.toAcademicYearId.toString());
      if (!from || !to || (b.status !== "applied" && b.status !== "cancelled")) return [];
      if (b.status === "cancelled" && (open || from.status !== "active" || to.status !== "pending")) return [];
      const count = (outcome: PromotionOutcome) => b.entries.filter((e) => e.outcome === outcome).length;
      const by = b.status === "applied" && b.decision?.by.role !== "system" ? b.decision?.by : undefined;
      return [
        {
          id: b._id.toString(),
          status: b.status,
          fromYear: { id: from._id.toString(), name: from.name },
          toYear: { id: to._id.toString(), name: to.name },
          summary: { total: b.entries.length, promote: count("promote"), retain: count("retain"), pending: count("pending"), leave: count("leave") },
          createdBy: { name: b.createdBy.name, role: b.createdBy.role },
          approvedBy: by ? { name: by.name, role: by.role } : null,
          at: (b.appliedAt ?? b.updatedAt).toISOString(),
        },
      ];
    });
  }

  /** Any list of the school as it is, or was: every student, what was decided and what became of them. */
  static async view(tenantId: string, id: string): Promise<PromotionDto> {
    const school = new Types.ObjectId(tenantId);
    const batch: IPromotionBatch | null = await PromotionBatch.findOne({ _id: id, tenantId: school }).lean();
    if (!batch) throw PROMOTION_NOT_FOUND();
    const [from, to] = await Promise.all([
      AcademicYear.findOne({ _id: batch.academicYearId, tenantId: school }).select("name status").lean(),
      AcademicYear.findOne({ _id: batch.toAcademicYearId, tenantId: school }).select("name status").lean(),
    ]);
    if (!from || !to) throw PROMOTION_NOT_FOUND();
    return toPromotionDto(batch, from, to);
  }

  /** The list as an Excel file: a row for every student, and a sheet that adds them up class by class. */
  static async sheet(tenantId: string, id: string): Promise<SheetFile> {
    const list = await PromotionPastService.view(tenantId, id);
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "EduCentrex";
    workbook.created = new Date();

    const done = list.status === "applied";
    addSheet(
      workbook,
      "Students",
      [
        { heading: "Admission no.", width: 16 },
        { heading: "Student", width: 28 },
        { heading: `Class in ${list.fromYear.name}`, width: 24 },
        { heading: "Result %", width: 10 },
        { heading: "Failed in", width: 28 },
        { heading: "Decision", width: 12 },
        { heading: `Class in ${list.toYear.name}`, width: 24 },
        ...(done ? [{ heading: "Since then", width: 28 }] : []),
      ],
      list.entries.map((e) => [
        e.admissionNumber,
        e.name,
        placeName(e.from),
        e.result?.percent ?? "",
        e.result?.failed.join(", ") ?? "",
        OUTCOMES[e.outcome],
        placeName(e.to),
        ...(done ? [e.later ?? ""] : []),
      ])
    );

    const classes = [...new Set(list.entries.map((e) => e.from.className))];
    const count = (className: string, outcome: PromotionOutcome) => list.entries.filter((e) => e.from.className === className && e.outcome === outcome).length;
    addSheet(
      workbook,
      "Class by class",
      [{ heading: `Class in ${list.fromYear.name}`, width: 24 }, { heading: "Students", width: 11 }, ...Object.values(OUTCOMES).map((heading) => ({ heading, width: 11 }))],
      [
        ...classes.map((name) => [name, list.entries.filter((e) => e.from.className === name).length, count(name, "promote"), count(name, "retain"), count(name, "pending"), count(name, "leave")]),
        ["All classes", list.summary.total, list.summary.promote, list.summary.retain, list.summary.pending, list.summary.leave],
      ]
    );
    return { buffer: Buffer.from(await workbook.xlsx.writeBuffer()), fileName: `promotion-${slug(list.fromYear.name)}-to-${slug(list.toYear.name)}.xlsx` };
  }
}
