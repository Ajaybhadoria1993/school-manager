import { Types } from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileStorage } from "../../../config/fileStorage";
import { env } from "../../../config/env";
import { StudentPhoto } from "../../documents/models/StudentPhoto";
import { memoryObjects } from "../objectStore";
import { deleteFileRecords, fileBytes, putRecordFile, removeStoredFiles, withKeptFiles } from "../storedFiles";

const R2 = { R2_ENDPOINT: "https://example.r2.cloudflarestorage.com", R2_BUCKET: "bucket", R2_ACCESS_KEY_ID: "id", R2_SECRET_ACCESS_KEY: "secret" };

describe("file storage settings", () => {
  it("keeps files in the database unless told otherwise", () => {
    expect(readFileStorage({}, false)).toEqual({ mode: "db", r2: null });
    expect(readFileStorage(R2, false).mode).toBe("db");
  });

  it("refuses r2 without all its settings, a made-up mode, and the test stand-in outside tests", () => {
    expect(() => readFileStorage({ FILE_STORAGE: "r2", ...R2, R2_BUCKET: "" }, false)).toThrow("R2_BUCKET");
    expect(() => readFileStorage({ FILE_STORAGE: "s3" }, false)).toThrow("FILE_STORAGE");
    expect(() => readFileStorage({ FILE_STORAGE: "memory" }, false)).toThrow("FILE_STORAGE");
  });
});

describe("a file's record", () => {
  const school = new Types.ObjectId();
  const filter = { tenantId: school, studentId: new Types.ObjectId() };
  const before = env.files.mode;
  const picture = (text: string) => ({ data: Buffer.from(text), contentType: "image/png" });
  const record = () => StudentPhoto.findOne(filter).lean();
  const read = async () => {
    const found = (await record())!;
    return (await fileBytes(found.storageKey, found.data)).toString();
  };

  beforeAll(async () => {
    await StudentPhoto.syncIndexes();
  });
  beforeEach(async () => {
    env.files.mode = "memory";
    await StudentPhoto.deleteMany(filter);
    memoryObjects.clear();
  });
  afterAll(() => {
    env.files.mode = before;
  });

  const save = (text: string) => putRecordFile(StudentPhoto, filter, "student-photo", school, picture(text));
  const keys = () => [...memoryObjects.keys()];
  const inUse = () => keys().filter((key) => !key.startsWith("trash/"));
  const trashed = () => keys().filter((key) => key.startsWith("trash/")).map((key) => memoryObjects.get(key)!.toString());

  it("names the object instead of holding the bytes, and a new file takes the old one's place", async () => {
    await save("first");
    const first = (await record())!;
    expect(first.data).toBeNull();
    expect(first.storageKey).toMatch(new RegExp(`^${env.appEnv}/${school.toString()}/student-photo/`));
    await save("second");
    expect(await read()).toBe("second");
    expect(inUse()).toEqual([(await record())!.storageKey]);
    expect(trashed()).toEqual(["first"]);
  });

  it("moves to object storage on the next upload, and back again", async () => {
    env.files.mode = "db";
    await save("in the database");
    expect((await record())!.storageKey).toBeNull();
    env.files.mode = "memory";
    expect(await read()).toBe("in the database");
    await save("in the bucket");
    expect(await read()).toBe("in the bucket");
    env.files.mode = "db";
    await save("back");
    expect((await record())!.storageKey).toBeNull();
    expect(await read()).toBe("back");
  });

  it("moves the object to the trash with its record, and when the record cannot be written", async () => {
    await save("photo");
    await deleteFileRecords(StudentPhoto, filter);
    expect(await record()).toBeNull();
    expect(inUse()).toEqual([]);
    expect(trashed()).toEqual(["photo"]);

    await expect(
      withKeptFiles("student-photo", school, [picture("lost")], async () => {
        throw new Error("write failed");
      })
    ).rejects.toThrow("write failed");
    expect(inUse()).toEqual([]);
    expect(trashed().sort()).toEqual(["lost", "photo"]);
  });

  it("never removes another server's object", async () => {
    const other = `another-server/${school.toString()}/student-photo/x`;
    memoryObjects.set(other, Buffer.from("theirs"));
    await removeStoredFiles([other]);
    expect(memoryObjects.has(other)).toBe(true);
  });
});
