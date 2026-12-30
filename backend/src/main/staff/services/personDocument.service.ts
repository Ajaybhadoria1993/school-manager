import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import type { PhotoOwner } from "../../profile/services/personPhoto.service";
import { typeOfDocument } from "../../students/services/studentFile.service";
import { ChangeRequestService, requestTargetOf, type Changer } from "../../requests/services/changeRequest.service";
import { changeableUntil } from "../../requests/constants";
import { sideFilter, type FileSide } from "../../students/models/StudentFile";
import { deleteFileRecords, fileBytes, putRecordFile } from "../../storage/storedFiles";
import { PersonDocument, type DocumentOwnerType } from "../models/PersonDocument";
import { StaffMember } from "../models/StaffMember";
import { Teacher } from "../models/Teacher";

type Kind = { key: string; label: string };

/** The papers a school takes from a teacher when they join. None is compulsory; each can be given any time later. */
export const TEACHER_DOCUMENTS: Kind[] = [
  { key: "aadhaarCard", label: "Aadhaar card" },
  { key: "panCard", label: "PAN card" },
  { key: "addressProof", label: "Address proof" },
  { key: "class10", label: "Class 10 certificate (date of birth)" },
  { key: "class12", label: "Class 12 certificate" },
  { key: "graduation", label: "Graduation degree / marksheet" },
  { key: "postGraduation", label: "Post graduation degree" },
  { key: "bed", label: "B.Ed / D.El.Ed certificate" },
  { key: "tet", label: "CTET / TET certificate" },
  { key: "experience", label: "Experience certificate" },
  { key: "relieving", label: "Relieving letter (last school)" },
  { key: "salarySlip", label: "Last salary slip" },
  { key: "bankProof", label: "Bank passbook / cancelled cheque" },
  { key: "pfDetails", label: "PF / UAN details" },
  { key: "policeVerification", label: "Police verification certificate" },
  { key: "medicalFitness", label: "Medical fitness certificate" },
  { key: "joiningLetter", label: "Signed joining letter" },
];

/** A staff member who does not teach: no teaching certificates; a driver's licence for those who drive. */
export const STAFF_DOCUMENTS: Kind[] = TEACHER_DOCUMENTS.flatMap((d) => {
  if (d.key === "bed" || d.key === "tet") return [];
  return d.key === "bankProof" ? [{ key: "drivingLicence", label: "Driving licence (for drivers)" }, d] : [d];
});

const ENDINGS: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const bad = (code: string, message: string) => ApiError.badRequest(message, code, [{ path: "document", message }]);
const notFound = (message: string) => ApiError.notFound(message, "DOCUMENT_NOT_FOUND");

type Record_ = { tenantId: Types.ObjectId; ownerType: DocumentOwnerType; ownerId: Types.ObjectId };


/** `changeableUntil`: the person looking gave it less than 15 minutes ago and may still change or remove it on their own (2026-12-30). */
type FileInfo = { name: string; size: number; contentType: string; uploadedAt: string; changeableUntil?: string };



/**
 * `owners`: the records of the one person (PersonPhotoService.ownersOf or ownersOfLogin), as for the photo: someone with a staff record and a
 * teacher record, or records in two mediums, has the same papers on all of them.
 */
export class PersonDocumentService {
  private static records(owners: PhotoOwner[]): Record_[] {
    return owners.flatMap((o) => (o.ownerType === "user" ? [] : [{ tenantId: o.tenantId, ownerType: o.ownerType, ownerId: o.ownerId }]));
  }

  /** Someone who teaches has the teacher's list, anyone else the staff list. */
  private static async kinds(owners: PhotoOwner[]): Promise<Kind[]> {
    for (const owner of PersonDocumentService.records(owners)) {
      if (owner.ownerType === "teacher" || (await StaffMember.exists({ tenantId: owner.tenantId, _id: owner.ownerId, alsoTeacher: true }))) return TEACHER_DOCUMENTS;
    }
    return STAFF_DOCUMENTS;
  }

  private static async kindOf(owners: PhotoOwner[], key: string): Promise<Kind> {
    const kind = (await PersonDocumentService.kinds(owners)).find((d) => d.key === key);
    if (!kind) throw notFound("There is no such document");
    return kind;
  }

  /** Each document with its front (`file`) and its optional back; `requestTarget`: the record a change request names (requestTargetOf). */
  static async list(owners: PhotoOwner[], viewerId?: string) {
    const fronts = new Map<string, FileInfo>();
    const backs = new Map<string, FileInfo>();
    for (const owner of PersonDocumentService.records(owners)) {
      for (const f of await PersonDocument.find(owner).select("key side fileName size contentType createdAt updatedAt uploadedBy").lean()) {
        const into = f.side === "back" ? backs : fronts;
        const until = changeableUntil(f, viewerId);
        if (!into.has(f.key)) into.set(f.key, { name: f.fileName, size: f.size, contentType: f.contentType, uploadedAt: f.updatedAt.toISOString(), ...(until ? { changeableUntil: until.toISOString() } : {}) });
      }
    }
    return {
      documents: (await PersonDocumentService.kinds(owners)).map((d) => ({ key: d.key, label: d.label, file: fronts.get(d.key) ?? null, back: backs.get(d.key) ?? null })),
      requestTarget: requestTargetOf(owners),
    };
  }

  static async file(owners: PhotoOwner[], key: string, side: FileSide = "front") {
    await PersonDocumentService.kindOf(owners, key);
    for (const owner of PersonDocumentService.records(owners)) {
      const found = await PersonDocument.findOne({ ...owner, key, side: sideFilter(side) }).lean();
      if (found) return { buffer: await fileBytes(found.storageKey, found.data), fileName: found.fileName, contentType: found.contentType };
    }
    throw notFound("No file has been uploaded for this document");
  }

  /** `uploaded`: what was given, for the school's notification (docs/notifications.md). */
  /**
   * A side given is locked: replacing it takes the school admin or a request the admin accepted (docs/requests.md); the person who gave it changes
   * it on their own for 15 minutes after (2026-12-30).
   */
  private static async unlock(owners: PhotoOwner[], who: Changer, key: string, side: FileSide, label: string) {
    const target = requestTargetOf(owners);
    if (!target) return;
    for (const owner of PersonDocumentService.records(owners)) {
      const given = await PersonDocument.findOne({ ...owner, key, side: sideFilter(side) }).select("createdAt uploadedBy").lean();
      if (given) {
        if (changeableUntil(given, who.userId)) return;
        break;
      }
    }
    await ChangeRequestService.unlock(who.tenantId, who, { kind: "person_document", targetId: target, part: side === "back" ? `${key}:back` : key }, label);
  }

  static async save(owners: PhotoOwner[], who: Changer, key: string, file: Buffer | undefined, side: FileSide = "front") {
    const kind = await PersonDocumentService.kindOf(owners, key);
    if (!file || file.length === 0) throw bad("DOCUMENT_MISSING", "Choose a file.");
    const contentType = typeOfDocument(file);
    if (!contentType) throw bad("DOCUMENT_TYPE", "The document must be a PDF, JPG, PNG or WebP file.");
    if (await PersonDocumentService.has(owners, key, side)) await PersonDocumentService.unlock(owners, who, key, side, kind.label);
    const label = side === "back" ? `${kind.label} back` : kind.label;
    for (const owner of PersonDocumentService.records(owners)) {
      const where = { tenantId: owner.tenantId, _id: owner.ownerId };
      const person = owner.ownerType === "teacher" ? await Teacher.findOne(where).select("name").lean() : await StaffMember.findOne(where).select("name").lean();
      const fileName = `${`${label} ${person?.name ?? ""}`.replace(/[\u0000-\u001f<>:"|?*/\\()]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120)}.${ENDINGS[contentType]}`;
      const fields = { side, size: file.length, fileName, uploadedBy: new Types.ObjectId(who.userId) };
      await putRecordFile(PersonDocument, { ...owner, key, side: sideFilter(side) }, "person-document", owner.tenantId, { data: file, contentType }, fields);
    }
    return { ...(await PersonDocumentService.list(owners, who.userId)), uploaded: kind.label };
  }

  /** Deleting a side given is locked as replacing it is. */
  static async remove(owners: PhotoOwner[], who: Changer, key: string, side: FileSide = "front") {
    const kind = await PersonDocumentService.kindOf(owners, key);
    if (!(await PersonDocumentService.has(owners, key, side))) return PersonDocumentService.list(owners, who.userId);
    await PersonDocumentService.unlock(owners, who, key, side, kind.label);
    for (const owner of PersonDocumentService.records(owners)) await deleteFileRecords(PersonDocument, { ...owner, key, side: sideFilter(side) });
    return PersonDocumentService.list(owners, who.userId);
  }

  static async has(owners: PhotoOwner[], key: string, side: FileSide = "front"): Promise<boolean> {
    for (const owner of PersonDocumentService.records(owners)) if (await PersonDocument.exists({ ...owner, key, side: sideFilter(side) })) return true;
    return false;
  }
}
