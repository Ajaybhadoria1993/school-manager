import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { StudentPhoto } from "../../documents/models/StudentPhoto";
import { pictureType } from "../../onboarding/services/onboarding.service";
import { documentType } from "../../profile/services/resume.service";
import { classNumber } from "../classNumber";
import { RESERVED_CATEGORIES, STUDENT_DOCUMENTS, type DocumentApplies } from "../constants";
import { Enrolment } from "../models/Enrolment";
import { Student, type IStudent } from "../models/Student";
import { StudentFile, sideFilter, type FileSide } from "../models/StudentFile";
import { ChangeRequestService, type RequestCaller } from "../../requests/services/changeRequest.service";
import { StudentSettings } from "../models/StudentSettings";
import type { DocumentListInput } from "../schemas/students.schemas";
import { currentClassNameOf } from "./classNames";
import { StudentSettingsService } from "./settings.service";
import { STUDENT_NOT_FOUND } from "./shared";
import { deleteFileRecords, fileBytes, putRecordFile } from "../../storage/storedFiles";

/** One kind of document of the school's list. */
export interface DocumentKind {
  key: string;
  label: string;
  /** The school asks for it. */
  on: boolean;
  /** The school's own (it can be taken off the list). */
  custom: boolean;
  /** Which students it is asked of. */
  applies: DocumentApplies;
}

export interface FileInfo {
  name: string;
  /** In bytes. */
  size: number;
  contentType: string;
  uploadedAt: string;
}

/** How complete a student's record is: the documents asked of them, and the details of their record. */
export interface StudentProfile {
  /** The photo of the ID card. */
  photo: boolean;
  /** `back`: the optional back side of the paper. */
  documents: { key: string; label: string; file: FileInfo | null; back: FileInfo | null }[];
  details: { key: string; label: string; done: boolean }[];
}

const asId = (id: string) => new Types.ObjectId(id);
const bad = (code: string, message: string) => ApiError.badRequest(message, code, [{ path: "document", message }]);

const ENDINGS: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** What the file really is, from its bytes: a PDF or a picture, or null (a teacher's documents are checked the same way). */
export function typeOfDocument(file: Buffer): string | null {
  const document = documentType(file);
  if (document === "application/pdf") return document;
  return document ? null : pictureType(file);
}

/** The name it is downloaded under: the document and the student's admission number, ending as the file really is. */
const nameFor = (label: string, admissionNumber: string, contentType: string) =>
  `${`${label} ${admissionNumber}`.replace(/[\u0000-\u001f<>:"|?*/\\]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120)}.${ENDINGS[contentType]}`;

/**
 * The admission documents of students (2026-11-30, the owner): the school keeps its own list of the documents it asks for (the usual
 * ones, switched on or off, and its own), each student has at most one file of each, uploaded at admission or any time later, and the
 * student's page says how complete the record is. A parent's documents asked of some students only (a TC from Class 1, a caste
 * certificate for SC / ST / OBC) are not asked of the others.
 */
export class StudentFileService {
  static async list(tenantId: string): Promise<{ items: DocumentKind[] }> {
    const saved = (await StudentSettings.findOne({ tenantId: asId(tenantId) }).select("documentList").lean())?.documentList ?? [];
    const switched = new Map(saved.map((item) => [item.key, item.on]));
    const usual = STUDENT_DOCUMENTS.map((d) => ({ key: d.key, label: d.label, applies: d.applies, custom: false, on: switched.get(d.key) ?? true }));
    const known = new Set<string>(STUDENT_DOCUMENTS.map((d) => d.key));
    const own = saved.filter((item) => !known.has(item.key)).map((item) => ({ key: item.key, label: item.label, applies: "all" as const, custom: true, on: item.on }));
    return { items: [...usual, ...own] };
  }

  /** The whole list at once: the usual ones keep their names; the school's own are what is sent. */
  static async saveList(tenantId: string, userId: string | null, input: DocumentListInput) {
    const usual = new Map(STUDENT_DOCUMENTS.map((d) => [d.key as string, d.label]));
    const documentList = input.items.map((item) => ({ key: item.key, label: usual.get(item.key) ?? item.label, on: item.on }));
    await StudentSettings.updateOne({ tenantId: asId(tenantId) }, { $set: { documentList, updatedBy: userId ? asId(userId) : null } }, { upsert: true });
    return StudentFileService.list(tenantId);
  }

  private static async studentOf(tenantId: string, studentId: string) {
    const student = await Student.findOne({ _id: studentId, tenantId: asId(tenantId) }).lean();
    if (!student) throw STUDENT_NOT_FOUND();
    return student;
  }

  /** Whether the school asks this document of this student. */
  static asked(kind: DocumentKind, student: Pick<IStudent, "category">, fromClassOne: boolean): boolean {
    if (!kind.on) return false;
    if (kind.applies === "classOne") return fromClassOne;
    if (kind.applies === "reserved") return !!student.category && RESERVED_CATEGORIES.includes(student.category);
    return true;
  }

  static async profile(tenantId: string, studentId: string): Promise<StudentProfile> {
    const school = asId(tenantId);
    const student = await StudentFileService.studentOf(tenantId, studentId);
    const [{ items }, files, photo, className, { fields: rules }] = await Promise.all([
      StudentFileService.list(tenantId),
      StudentFile.find({ tenantId: school, studentId: student._id }).select("key side fileName size contentType updatedAt").lean(),
      StudentPhoto.exists({ tenantId: school, studentId: student._id }),
      currentClassNameOf(school, student._id.toString()),
      StudentSettingsService.get(tenantId),
    ]);
    const fromClassOne = !!className && classNumber(className) !== null;
    const info = (f: (typeof files)[number]): FileInfo => ({ name: f.fileName, size: f.size, contentType: f.contentType, uploadedAt: f.updatedAt.toISOString() });
    const byKey = new Map(files.filter((f) => f.side !== "back").map((f) => [f.key, info(f)]));
    const backs = new Map(files.filter((f) => f.side === "back").map((f) => [f.key, info(f)]));
    // A file already received stays in the list, whatever the school asks now, so it is never out of sight.
    const documents = items
      .filter((kind) => byKey.has(kind.key) || StudentFileService.asked(kind, student, fromClassOne))
      .map((kind) => ({ key: kind.key, label: kind.label, file: byKey.get(kind.key) ?? null, back: backs.get(kind.key) ?? null }));

    const details: StudentProfile["details"] = [];
    const add = (key: string, label: string, done: unknown) => details.push({ key, label, done: !!done });
    const address = student.address;
    if (rules.addressLine1 !== "hidden") add("address", "Address", address?.line1 && address.city && address.state && address.pincode);
    if (rules.category !== "hidden") add("category", "Category", student.category);
    if (rules.bloodGroup !== "hidden") add("bloodGroup", "Blood group", student.bloodGroup);
    if (rules.aadhaarNumber !== "hidden") add("aadhaarNumber", "Aadhaar number", student.aadhaarNumber);
    if (fromClassOne && rules.previousSchoolName !== "hidden") add("previousSchool", "Previous school", student.previousSchool?.name);
    // The IDs and other details only when the school made them mandatory.
    const ifNeeded = [
      ["samagraId", "Samagra ID"],
      ["apaarId", "APAAR ID"],
      ["pen", "PEN"],
      ["srNumber", "SR / Scholar number"],
      ["formNumber", "Form number"],
      ["house", "House"],
      ["religion", "Religion"],
      ["nationality", "Nationality"],
      ["emergencyMobile", "Emergency number"],
      ["disability", "Disability (CWSN)"],
      ["medicalNotes", "Medical conditions"],
    ] as const;
    for (const [key, label] of ifNeeded) if (rules[key] === "required") add(key, label, student[key]);
    const enrolled = student.status === "active" ? await Enrolment.findOne({ tenantId: school, studentId: student._id, status: "active" }).sort({ _id: -1 }).select("rollNumber").lean() : null;
    if (enrolled) add("rollNumber", "Roll number", enrolled.rollNumber);
    const relations = new Set(student.guardians.map((g) => g.relation));
    add("bothParents", "Father and mother", relations.has("Father") && relations.has("Mother"));
    return { photo: !!photo, documents, details };
  }

  /**
   * Gives the file of one side of a document. A side already given is locked (docs/requests.md): replacing it takes the school admin, or a
   * request of the caller's the admin accepted (`caller`: null for the school's own work, such as a bulk upload, which only gives new files).
   */
  static async save(tenantId: string, caller: RequestCaller | null, studentId: string, key: string, file: Buffer | undefined, side: FileSide = "front") {
    const student = await StudentFileService.studentOf(tenantId, studentId);
    const kind = (await StudentFileService.list(tenantId)).items.find((item) => item.key === key && item.on);
    if (!kind) throw ApiError.notFound("This document is not on your school's list", "DOCUMENT_NOT_FOUND");
    if (!file || file.length === 0) throw bad("DOCUMENT_MISSING", "Choose a file.");
    const contentType = typeOfDocument(file);
    if (!contentType) throw bad("DOCUMENT_TYPE", "The document must be a PDF, JPG, PNG or WebP file.");
    const where = { tenantId: asId(tenantId), studentId: student._id, key, side: sideFilter(side) };
    if (await StudentFile.exists(where)) await StudentFileService.unlock(tenantId, caller, studentId, key, side, kind.label);
    const label = side === "back" ? `${kind.label} back` : kind.label;
    const fields = { side, size: file.length, fileName: nameFor(label, student.admissionNumber, contentType), uploadedBy: caller ? asId(caller.userId) : null };
    await putRecordFile(StudentFile, where, "student-file", tenantId, { data: file, contentType }, fields);
    return StudentFileService.profile(tenantId, studentId);
  }

  /** The lock of one side given: see save. */
  private static async unlock(tenantId: string, caller: RequestCaller | null, studentId: string, key: string, side: FileSide, label: string) {
    if (!caller) throw ApiError.conflict(`${label} was given already.`, "CHANGE_NEEDS_REQUEST");
    await ChangeRequestService.unlock(tenantId, caller, { kind: "student_document", targetId: studentId, part: side === "back" ? `${key}:back` : key }, label);
  }

  /** Whether a file has already been given for this side of the document. */
  static async hasFile(tenantId: string, studentId: string, key: string, side: FileSide = "front"): Promise<boolean> {
    const student = await StudentFileService.studentOf(tenantId, studentId);
    return !!(await StudentFile.exists({ tenantId: asId(tenantId), studentId: student._id, key, side: sideFilter(side) }));
  }

  static async file(tenantId: string, studentId: string, key: string, side: FileSide = "front") {
    const student = await StudentFileService.studentOf(tenantId, studentId);
    const found = await StudentFile.findOne({ tenantId: asId(tenantId), studentId: student._id, key, side: sideFilter(side) }).lean();
    if (!found) throw ApiError.notFound("No file has been uploaded for this document", "DOCUMENT_NOT_FOUND");
    return { buffer: await fileBytes(found.storageKey, found.data), fileName: found.fileName, contentType: found.contentType };
  }

  /** Deleting a side given is locked as replacing it is. */
  static async remove(tenantId: string, caller: RequestCaller, studentId: string, key: string, side: FileSide = "front") {
    const student = await StudentFileService.studentOf(tenantId, studentId);
    const where = { tenantId: asId(tenantId), studentId: student._id, key, side: sideFilter(side) };
    if (await StudentFile.exists(where)) {
      const label = (await StudentFileService.list(tenantId)).items.find((item) => item.key === key)?.label ?? "This document";
      await StudentFileService.unlock(tenantId, caller, studentId, key, side, label);
      await deleteFileRecords(StudentFile, where);
    }
    return StudentFileService.profile(tenantId, studentId);
  }
}
