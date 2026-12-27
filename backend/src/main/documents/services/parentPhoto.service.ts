import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { pictureType } from "../../onboarding/services/onboarding.service";
import { Student } from "../../students/models/Student";
import { deleteFileRecords, putRecordFile } from "../../storage/storedFiles";
import { ParentPhoto } from "../models/ParentPhoto";
import { dataUrlOf } from "./photo.service";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(id.toString());
const STUDENT_NOT_FOUND = () => ApiError.notFound("Student not found", "STUDENT_NOT_FOUND");
const PARENT_NOT_FOUND = () => ApiError.notFound("This parent is not one of the student's parents.", "GUARDIAN_NOT_FOUND");

type Link = { guardianId: Types.ObjectId; name?: string | null };

/**
 * Whose photo a parent of this child has: the parent's own (studentId null, the same on all their children's pages), or, when this child's link
 * holds a parent of another name on the same number (a brother's child), this child's own parent's photo under the child's id.
 */
const ownerOf = (school: Types.ObjectId, studentId: Types.ObjectId, link: Link) => ({ tenantId: school, guardianId: link.guardianId, studentId: link.name ? studentId : null });

/** The photos of a student's parents, shown on the student's page; a parent with none is drawn by the page (a man for a father, a woman for a mother). */
export class ParentPhotoService {
  private static async studentOf(school: Types.ObjectId, studentId: string) {
    const student = Types.ObjectId.isValid(studentId) ? await Student.findOne({ _id: studentId, tenantId: school }).select("_id guardians.guardianId guardians.name").lean() : null;
    if (!student) throw STUDENT_NOT_FOUND();
    return student as { _id: Types.ObjectId; guardians: Link[] };
  }

  private static async linkOf(school: Types.ObjectId, studentId: string, guardianId: string) {
    const student = await ParentPhotoService.studentOf(school, studentId);
    const link = Types.ObjectId.isValid(guardianId) ? student.guardians.find((g) => g.guardianId.equals(guardianId)) : undefined;
    if (!link) throw PARENT_NOT_FOUND();
    return { student, link };
  }

  /** `{ photos: { [guardianId]: "data:image/...;base64,..." } }`: only the parents who have one. */
  static async list(tenantId: string, studentId: string): Promise<{ photos: Record<string, string> }> {
    const school = asId(tenantId);
    const student = await ParentPhotoService.studentOf(school, studentId);
    if (student.guardians.length === 0) return { photos: {} };
    const found = await ParentPhoto.find({ tenantId: school, guardianId: { $in: student.guardians.map((g) => g.guardianId) }, studentId: { $in: [null, student._id] } }).lean();
    const photos: Record<string, string> = {};
    for (const link of student.guardians) {
      const want = ownerOf(school, student._id, link).studentId;
      const photo = found.find((p) => p.guardianId.equals(link.guardianId) && (want ? !!p.studentId?.equals(want) : p.studentId === null));
      if (photo) photos[link.guardianId.toString()] = await dataUrlOf(photo);
    }
    return { photos };
  }

  static async save(tenantId: string, studentId: string, guardianId: string, file: Buffer | undefined) {
    const school = asId(tenantId);
    const { student, link } = await ParentPhotoService.linkOf(school, studentId, guardianId);
    if (!file || file.length === 0) throw ApiError.badRequest("Choose a photo.", "PHOTO_MISSING", [{ path: "photo", message: "Choose a photo." }]);
    const contentType = pictureType(file);
    if (!contentType) throw ApiError.badRequest("The photo must be a PNG, JPG or WebP picture.", "PHOTO_NOT_IMAGE", [{ path: "photo", message: "The photo must be a PNG, JPG or WebP picture." }]);
    await putRecordFile(ParentPhoto, ownerOf(school, student._id, link), "parent-photo", school, { data: file, contentType });
    return ParentPhotoService.list(tenantId, studentId);
  }

  static async remove(tenantId: string, studentId: string, guardianId: string) {
    const school = asId(tenantId);
    const { student, link } = await ParentPhotoService.linkOf(school, studentId, guardianId);
    await deleteFileRecords(ParentPhoto, ownerOf(school, student._id, link));
    return ParentPhotoService.list(tenantId, studentId);
  }
}
