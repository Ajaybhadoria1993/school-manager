import { randomUUID } from "crypto";
import type { FilterQuery, Model, Types } from "mongoose";
import { env } from "../../config/env";
import { reportError } from "../../utils/logger";
import { objectStore } from "./objectStore";

/**
 * A record that holds an uploaded file keeps its bytes itself (`data`) or names them in object storage (`storageKey`), never both
 * (docs/file-storage.md). Every write, read and delete of such a file goes through here.
 */
export type FileKind =
  | "diary"
  | "exam-chapter"
  | "inquiry-resume"
  | "marksheet-logo"
  | "parent-photo"
  | "person-document"
  | "person-photo"
  | "pickup-photo"
  | "school-logo"
  | "student-file"
  | "student-photo"
  | "teacher-resume";

export interface StoredFile {
  data: Buffer | null;
  storageKey: string | null;
}

/** The two fields of a file's record, for its schema. */
export const storedFileFields = {
  data: {
    type: Buffer,
    default: null,
    required(this: { storageKey?: string | null }) {
      return !this.storageKey;
    },
  },
  storageKey: { type: String, default: null },
};

type School = string | Types.ObjectId;
type NewFile = { data: Buffer; contentType: string };

/** Puts a new file where this server keeps files; the answer is what its record stores. */
async function keepFile(kind: FileKind, school: School, { data, contentType }: NewFile): Promise<StoredFile> {
  if (env.files.mode === "db") return { data, storageKey: null };
  const storageKey = `${env.appEnv}/${school.toString()}/${kind}/${randomUUID()}`;
  await objectStore().put(storageKey, data, contentType);
  return { data: null, storageKey };
}

/** The bytes of a file, wherever its record says they are. `inline` is the record's own copy, as a lean read or a document gives it. */
export async function fileBytes(storageKey: string | null | undefined, inline: unknown): Promise<Buffer> {
  if (storageKey) return objectStore().get(storageKey);
  return Buffer.isBuffer(inline) ? inline : Buffer.from((inline as { buffer: Uint8Array }).buffer);
}

/**
 * Moves files to the trash in object storage, after their records stopped naming them. Only this server's own (by the key's first
 * part): a server running on a copy of another's database must not remove that one's files. A failure leaves an unused object, not a
 * broken record.
 */
export async function removeStoredFiles(keys: readonly (string | null | undefined)[]): Promise<void> {
  const own = keys.filter((key): key is string => !!key && key.startsWith(`${env.appEnv}/`));
  await Promise.all(
    own.map(async (key) => {
      try {
        await objectStore().moveToTrash(key);
      } catch (err) {
        reportError(err, { source: "fileStorage.remove", key });
      }
    })
  );
}

/** Keeps new files, then runs `write` to make their records. When anything fails, no file is left behind. */
export async function withKeptFiles<F extends NewFile, R>(kind: FileKind, school: School, files: F[], write: (kept: (Omit<F, "data"> & StoredFile)[]) => Promise<R>): Promise<R> {
  const kept: (Omit<F, "data"> & StoredFile)[] = [];
  try {
    for (const file of files) kept.push({ ...file, ...(await keepFile(kind, school, file)) });
    return await write(kept);
  } catch (err) {
    await removeStoredFiles(kept.map((file) => file.storageKey));
    throw err;
  }
}

/** Writes a file into the one record `filter` names (made when it is not there), and removes the file it replaces. */
export async function putRecordFile<T>(model: Model<T>, filter: FilterQuery<T>, kind: FileKind, school: School, file: NewFile, fields: Record<string, unknown> = {}): Promise<void> {
  const previous = await withKeptFiles(kind, school, [file], ([kept]) =>
    model
      .findOneAndUpdate(filter, { $set: { ...fields, ...kept } }, { upsert: true, new: false, setDefaultsOnInsert: true })
      .select("storageKey")
      .lean<{ storageKey?: string | null } | null>()
      .exec()
  );
  await removeStoredFiles([previous?.storageKey]);
}

/** Deletes the records `filter` matches, and their files with them. */
export async function deleteFileRecords<T>(model: Model<T>, filter: FilterQuery<T>): Promise<void> {
  const rows = await model.find(filter).select("storageKey").lean<{ storageKey?: string | null }[]>();
  await model.deleteMany(filter);
  await removeStoredFiles(rows.map((row) => row.storageKey));
}
