import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { storedFileFields } from "../../storage/storedFiles";

export const FILE_SIDES = ["front", "back"] as const;
export type FileSide = (typeof FILE_SIDES)[number];
/** Who gave a file: the school's staff, or the parent from the parent app (2026-12-27). */
export const FILE_UPLOADERS = ["school", "parent"] as const;
export type FileUploader = (typeof FILE_UPLOADERS)[number];
/** The filter of one side: a file given before sides has none and is the front. */
export const sideFilter = (side: FileSide) => (side === "back" ? "back" : { $ne: "back" as const });

/**
 * One admission document of a student (birth certificate, TC...), as the school received it: at most one file of each kind a student
 * (`key`: a kind of the school's list, see constants STUDENT_DOCUMENTS). Year-free: a child's papers do not change with the session.
 */
export interface IStudentFile {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  studentId: Types.ObjectId;
  key: string;
  /** The front of the paper (also every file given before sides, which has none), or its back: the back is optional (2026-12-08). */
  side?: FileSide;
  fileName: string;
  contentType: string;
  /** In bytes. */
  size: number;
  /** The bytes, or null when they are in object storage under storageKey. */
  data: Buffer | null;
  storageKey: string | null;
  uploadedBy: Types.ObjectId | null;
  /** Who gave it (2026-12-27): the school's staff, or the child's parent from the parent app. A file from before has none: the school's. */
  uploader?: FileUploader;
  createdAt: Date;
  updatedAt: Date;
}

const studentFileSchema = new Schema<IStudentFile>(
  {
    studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true },
    key: { type: String, required: true, maxlength: 40 },
    side: { type: String, enum: FILE_SIDES, default: "front" },
    fileName: { type: String, required: true, maxlength: 140 },
    contentType: { type: String, required: true },
    size: { type: Number, required: true },
    ...storedFileFields,
    uploadedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    uploader: { type: String, enum: FILE_UPLOADERS, default: "school" },
  },
  { timestamps: true }
);

studentFileSchema.plugin(tenantScope);
studentFileSchema.index({ tenantId: 1, studentId: 1, key: 1, side: 1 }, { unique: true, name: "one_file_per_student_document_side" });

export const StudentFile = model<IStudentFile>("StudentFile", studentFileSchema);
