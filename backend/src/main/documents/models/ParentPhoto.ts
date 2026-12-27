import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { storedFileFields } from "../../storage/storedFiles";

/**
 * A parent's photo (2026-12-27, the owner: "student ki image ke saath parent ki bhi image ka option"), shown on their child's page; with none the
 * page draws a man for a father and a woman for a mother. A parent is one record for all their children, so their photo is too (`studentId`
 * null). A child whose link holds a parent of their own (another name on the same number, see `parentOf`) has that parent's photo apart, under
 * the child's id. Like a student's photo it has no public address: it comes inside the answers of people who may see the student.
 */
export interface IParentPhoto {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  guardianId: Types.ObjectId;
  /** null: the parent's own photo, for every child; a student: the photo of this child's own parent on that number. */
  studentId: Types.ObjectId | null;
  /** The bytes, or null when they are in object storage under storageKey. */
  data: Buffer | null;
  storageKey: string | null;
  contentType: string;
  createdAt: Date;
  updatedAt: Date;
}

const parentPhotoSchema = new Schema<IParentPhoto>(
  {
    guardianId: { type: Schema.Types.ObjectId, ref: "Guardian", required: true, immutable: true },
    studentId: { type: Schema.Types.ObjectId, ref: "Student", default: null, immutable: true },
    ...storedFileFields,
    contentType: { type: String, required: true },
  },
  { timestamps: true }
);

parentPhotoSchema.plugin(tenantScope);
parentPhotoSchema.index({ tenantId: 1, guardianId: 1, studentId: 1 }, { unique: true, name: "one_photo_per_parent" });

export const ParentPhoto = model<IParentPhoto>("ParentPhoto", parentPhotoSchema);
