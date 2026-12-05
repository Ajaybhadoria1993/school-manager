import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import type { PhotoOwner } from "../../profile/services/personPhoto.service";
import { typeOfDocument } from "../../students/services/studentFile.service";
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

  static async list(owners: PhotoOwner[]) {
    const byKey = new Map<string, { name: string; size: number; contentType: string; uploadedAt: string }>();
    for (const owner of PersonDocumentService.records(owners)) {
      for (const f of await PersonDocument.find(owner).select("key fileName size contentType updatedAt").lean()) {
        if (!byKey.has(f.key)) byKey.set(f.key, { name: f.fileName, size: f.size, contentType: f.contentType, uploadedAt: f.updatedAt.toISOString() });
      }
    }
    return { documents: (await PersonDocumentService.kinds(owners)).map((d) => ({ key: d.key, label: d.label, file: byKey.get(d.key) ?? null })) };
  }

  static async file(owners: PhotoOwner[], key: string) {
    await PersonDocumentService.kindOf(owners, key);
    for (const owner of PersonDocumentService.records(owners)) {
      const found = await PersonDocument.findOne({ ...owner, key }).lean();
      if (found) return { buffer: Buffer.from((found.data as unknown as { buffer: Uint8Array }).buffer), fileName: found.fileName, contentType: found.contentType };
    }
    throw notFound("No file has been uploaded for this document");
  }

  /** `uploaded`: what was given, for the school's notification (docs/notifications.md). */
  static async save(owners: PhotoOwner[], userId: string, key: string, file: Buffer | undefined) {
    const kind = await PersonDocumentService.kindOf(owners, key);
    if (!file || file.length === 0) throw bad("DOCUMENT_MISSING", "Choose a file.");
    const contentType = typeOfDocument(file);
    if (!contentType) throw bad("DOCUMENT_TYPE", "The document must be a PDF, JPG, PNG or WebP file.");
    for (const owner of PersonDocumentService.records(owners)) {
      const where = { tenantId: owner.tenantId, _id: owner.ownerId };
      const person = owner.ownerType === "teacher" ? await Teacher.findOne(where).select("name").lean() : await StaffMember.findOne(where).select("name").lean();
      const fileName = `${`${kind.label} ${person?.name ?? ""}`.replace(/[\u0000-\u001f<>:"|?*/\\()]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120)}.${ENDINGS[contentType]}`;
      await PersonDocument.updateOne({ ...owner, key }, { $set: { data: file, contentType, size: file.length, fileName, uploadedBy: new Types.ObjectId(userId) } }, { upsert: true });
    }
    return { ...(await PersonDocumentService.list(owners)), uploaded: kind.label };
  }

  static async remove(owners: PhotoOwner[], key: string) {
    await PersonDocumentService.kindOf(owners, key);
    for (const owner of PersonDocumentService.records(owners)) await PersonDocument.deleteOne({ ...owner, key });
    return PersonDocumentService.list(owners);
  }

  static async has(owners: PhotoOwner[], key: string): Promise<boolean> {
    for (const owner of PersonDocumentService.records(owners)) if (await PersonDocument.exists({ ...owner, key })) return true;
    return false;
  }
}
