import { Types } from "mongoose";
import { ChangeRequestService, type RequestCaller } from "../../requests/services/changeRequest.service";
import { ApiError } from "../../../utils/ApiError";
import { documentType, resumeFileName } from "../../profile/services/resume.service";
import { personOf } from "../../users/services/personOf";
import { WhatsAppMessages } from "../../whatsapp/services/whatsappMessages";
import { cameFor, PERSON_KINDS, type InquiryKind, type PersonKind } from "../constants";
import { Inquiry } from "../models/Inquiry";
import { InquiryResume } from "../models/InquiryResume";
import { PersonInquiry, type IPersonInquiry } from "../models/PersonInquiry";
import type { CreatePersonInput, PersonListQuery, UpdatePersonInput } from "../schemas/inquiries.schemas";
import { deleteFileRecords, fileBytes, putRecordFile } from "../../storage/storedFiles";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(id.toString());
/** Added on these days, in India (the days a person came to the school). */
export const cameBetween = (from: string, to: string) => ({ $gte: new Date(`${from}T00:00:00.000+05:30`), $lte: new Date(`${to}T23:59:59.999+05:30`) });
/** The day someone came, in India: "2026-12-27". */
const dayInIndia = (at: Date) => new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 10);
const NOT_FOUND = () => ApiError.notFound("Inquiry not found", "INQUIRY_NOT_FOUND");
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const bad = (code: string, message: string) => ApiError.badRequest(message, code, [{ path: "resume", message }]);

export interface ResumeInfo {
  name: string;
  /** In bytes. */
  size: number;
  uploadedAt: string;
}
export interface PersonInquiryDto {
  id: string;
  kind: PersonKind;
  name: string;
  mobile: string;
  email: string | null;
  wants: string | null;
  notes: string | null;
  resume: ResumeInfo | null;
  createdBy: string;
  createdAt: string;
}
/** How many of each kind the school keeps: the numbers on the Inquiries page's tabs. */
export type KindCounts = Record<InquiryKind, number>;

function dtoOf(p: IPersonInquiry): PersonInquiryDto {
  return {
    id: p._id.toString(),
    kind: p.kind,
    name: p.name,
    mobile: p.mobile,
    email: p.email,
    wants: p.wants,
    notes: p.notes,
    resume: p.resume ? { name: p.resume.fileName, size: p.resume.size, uploadedAt: p.resume.uploadedAt.toISOString() } : null,
    createdBy: p.createdBy.name,
    createdAt: p.createdAt.toISOString(),
  };
}

/** Teachers, staff and anyone else who came to the desk (docs/inquiries.md > People). */
export class PeopleInquiryService {
  static async exists(school: string, id: string): Promise<void> {
    if (!(await PersonInquiry.exists({ _id: asId(id), tenantId: asId(school) }))) throw NOT_FOUND();
  }

  static async kindCounts(school: string): Promise<KindCounts> {
    const tenantId = asId(school);
    const [student, rows] = await Promise.all([
      Inquiry.countDocuments({ tenantId }),
      PersonInquiry.aggregate<{ _id: PersonKind; n: number }>([{ $match: { tenantId } }, { $group: { _id: "$kind", n: { $sum: 1 } } }]),
    ]);
    const counts = { student } as KindCounts;
    for (const kind of PERSON_KINDS) counts[kind] = rows.find((r) => r._id === kind)?.n ?? 0;
    return counts;
  }

  static async list(school: string, q: PersonListQuery): Promise<{ items: PersonInquiryDto[]; total: number; page: number; hasMore: boolean; counts: KindCounts }> {
    const filter: Record<string, unknown> = { tenantId: asId(school), kind: q.kind };
    if (q.from && q.to) filter.createdAt = cameBetween(q.from, q.to);
    if (q.search) {
      const rx = new RegExp(escape(q.search), "i");
      filter.$or = [{ name: rx }, { mobile: rx }, { wants: rx }];
    }
    const [rows, total, counts] = await Promise.all([
      PersonInquiry.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((q.page - 1) * q.limit)
        .limit(q.limit)
        .lean(),
      PersonInquiry.countDocuments(filter),
      PeopleInquiryService.kindCounts(school),
    ]);
    return { items: rows.map((r) => dtoOf(r as IPersonInquiry)), total, page: q.page, hasMore: q.page * q.limit < total, counts };
  }

  static async create(school: string, userId: string, input: CreatePersonInput): Promise<PersonInquiryDto> {
    const made = await PersonInquiry.create({
      tenantId: asId(school),
      kind: input.kind,
      name: input.name,
      mobile: input.mobile,
      email: input.email ?? null,
      wants: input.wants ?? null,
      notes: input.notes ?? null,
      createdBy: await personOf(userId),
    });
    return dtoOf(made.toObject() as IPersonInquiry);
  }

  /** Thanks them on WhatsApp when the school presses the button. Gives the number it went to, or says why it did not go. */
  static async sendOnWhatsApp(school: string, id: string): Promise<{ mobile: string }> {
    const p = await PersonInquiry.findOne({ _id: asId(id), tenantId: asId(school) }).select("mobile name kind wants createdAt").lean();
    if (!p) throw NOT_FOUND();
    return WhatsAppMessages.visitNow(school, id, { mobile: p.mobile, name: p.name, about: cameFor(p.kind, p.wants), date: dayInIndia(p.createdAt) });
  }

  static async update(school: string, id: string, input: UpdatePersonInput): Promise<PersonInquiryDto> {
    const set: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input)) set[key] = value ?? null;
    const changed = await PersonInquiry.findOneAndUpdate({ _id: asId(id), tenantId: asId(school) }, { $set: set }, { new: true, runValidators: true }).lean();
    if (!changed) throw NOT_FOUND();
    return dtoOf(changed as IPersonInquiry);
  }

  /** A PDF or Word file (checked by its bytes). The file is written first, then the record says it has one. */
  /** A resume given is locked (docs/requests.md): replacing or deleting it takes the school admin or a request the admin accepted. */
  private static async unlock(school: string, caller: RequestCaller, id: string) {
    const given = await PersonInquiry.exists({ _id: asId(id), tenantId: asId(school), resume: { $ne: null } });
    if (given) await ChangeRequestService.unlock(school, caller, { kind: "inquiry_resume", targetId: id, part: "resume" }, "The resume");
  }

  static async saveResume(school: string, caller: RequestCaller, id: string, file: { buffer: Buffer; originalname: string } | undefined): Promise<PersonInquiryDto> {
    if (!file || file.buffer.length === 0) throw bad("RESUME_MISSING", "Choose a file for the resume.");
    const contentType = documentType(file.buffer);
    if (!contentType) throw bad("RESUME_NOT_DOCUMENT", "The resume must be a PDF or Word file.");
    await PeopleInquiryService.unlock(school, caller, id);
    const tenantId = asId(school);
    const inquiryId = asId(id);
    const fileName = resumeFileName(file.originalname, contentType);
    await putRecordFile(InquiryResume, { tenantId, inquiryId }, "inquiry-resume", tenantId, { data: file.buffer, contentType }, { fileName });
    const changed = await PersonInquiry.findOneAndUpdate(
      { _id: inquiryId, tenantId },
      { $set: { resume: { fileName, size: file.buffer.length, uploadedAt: new Date() } } },
      { new: true }
    ).lean();
    if (!changed) throw NOT_FOUND();
    return dtoOf(changed as IPersonInquiry);
  }

  static async resumeFile(school: string, id: string) {
    const found = await InquiryResume.findOne({ tenantId: asId(school), inquiryId: asId(id) }).select("data storageKey contentType fileName").lean();
    if (!found) throw ApiError.notFound("No resume has been uploaded", "RESUME_NOT_FOUND");
    return { buffer: await fileBytes(found.storageKey, found.data), fileName: found.fileName, contentType: found.contentType };
  }

  static async removeResume(school: string, caller: RequestCaller, id: string): Promise<PersonInquiryDto> {
    await PeopleInquiryService.unlock(school, caller, id);
    const tenantId = asId(school);
    const changed = await PersonInquiry.findOneAndUpdate({ _id: asId(id), tenantId }, { $set: { resume: null } }, { new: true }).lean();
    if (!changed) throw NOT_FOUND();
    await deleteFileRecords(InquiryResume, { tenantId, inquiryId: asId(id) });
    return dtoOf(changed as IPersonInquiry);
  }
}
