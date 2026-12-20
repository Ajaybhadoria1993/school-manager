import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import type { R2Settings } from "../../config/fileStorage";
import { env } from "../../config/env";

export interface ObjectStore {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  /** Moves an object under trash/. A rule on the bucket deletes it from there after 30 days (docs/file-storage.md). */
  moveToTrash(key: string): Promise<void>;
}

const inTrash = (key: string) => `trash/${key}`;

/** What the tests' stand-in for R2 holds (FILE_STORAGE=memory is refused outside tests). */
export const memoryObjects = new Map<string, Buffer>();

const memoryStore: ObjectStore = {
  async put(key, body) {
    memoryObjects.set(key, Buffer.from(body));
  },
  async get(key) {
    const found = memoryObjects.get(key);
    if (!found) throw new Error(`No object ${key}`);
    return found;
  },
  async moveToTrash(key) {
    const found = memoryObjects.get(key);
    if (found) memoryObjects.set(inTrash(key), found);
    memoryObjects.delete(key);
  },
};

/** Cloudflare R2, spoken to as S3. The bucket is private: files reach people only through the API's own checks. */
function r2Store({ endpoint, bucket, accessKeyId, secretAccessKey }: R2Settings): ObjectStore {
  const client = new S3Client({
    region: "auto",
    endpoint,
    credentials: { accessKeyId, secretAccessKey },
    // R2 does not take every checksum the SDK adds on its own.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return {
    async put(key, body, contentType) {
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType }));
    },
    async get(key) {
      const found = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      return Buffer.from(await found.Body!.transformToByteArray());
    },
    async moveToTrash(key) {
      await client.send(new CopyObjectCommand({ Bucket: bucket, CopySource: `${bucket}/${key}`, Key: inTrash(key) }));
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
  };
}

let r2: ObjectStore | null = null;

export function objectStore(): ObjectStore {
  if (env.files.mode === "memory") return memoryStore;
  if (!env.files.r2) throw new Error("This file is kept in R2, but the R2_* settings are not set on this server");
  return (r2 ??= r2Store(env.files.r2));
}
