import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { FILE_SIDES, type FileSide } from "../../students/models/StudentFile";
import { storedFileFields } from "../../storage/storedFiles";

export const DOCUMENT_OWNERS = ["teacher", "staff"] as const;
export type DocumentOwnerType = (typeof DOCUMENT_OWNERS)[number];

/**
 * One joining document of a teacher or a staff member (PAN card, degree...): at most one file of each kind (`key`) per record. Year-free: a
 * person's papers do not change with the session. Kept apart from the record, which is read all the time, and never at a public address.
 */
export interface IPersonDocument {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  ownerType: DocumentOwnerType;
  ownerId: Types.ObjectId;
  key: string;
  /** The front (also every file given before sides), or the optional back (2026-12-08). */
  side?: FileSide;
  fileName: string;
  contentType: string;
  /** In bytes. */
  size: number;
  /** The bytes, or null when they are in object storage under storageKey. */
  data: Buffer | null;
  storageKey: string | null;
  uploadedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const personDocumentSchema = new Schema<IPersonDocument>(
  {
    ownerType: { type: String, enum: DOCUMENT_OWNERS, required: true, immutable: true },
    ownerId: { type: Schema.Types.ObjectId, required: true, immutable: true },
    key: { type: String, required: true, maxlength: 40 },
    side: { type: String, enum: FILE_SIDES, default: "front" },
    fileName: { type: String, required: true, maxlength: 140 },
    contentType: { type: String, required: true },
    size: { type: Number, required: true },
    ...storedFileFields,
    uploadedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

personDocumentSchema.plugin(tenantScope);
personDocumentSchema.index({ tenantId: 1, ownerType: 1, ownerId: 1, key: 1, side: 1 }, { unique: true, name: "one_file_per_person_document_side" });

export const PersonDocument = model<IPersonDocument>("PersonDocument", personDocumentSchema);
