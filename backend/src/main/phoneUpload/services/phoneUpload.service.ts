import { FEATURE_OFF, isFeatureOff } from "../../features/services/featureAccess.service";
import { createHash, randomBytes } from "crypto";
import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { compressPdf } from "../../../utils/compressPdf";
import { diaryFileName, diaryFileType, MAX_DIARY_FILE_BYTES, TOO_BIG } from "../../classroom/services/diaryFiles";
import { fileBytes } from "../../storage/storedFiles";
import { ALL_TENANTS } from "../../tenants/plugins/tenantScope";
import { Tenant } from "../../tenants/models/Tenant";
import { PhoneUpload } from "../models/PhoneUpload";

export const PHONE_UPLOAD_SECONDS = 10 * 60;

const GONE = () => ApiError.notFound("This code has expired. Scan the new QR code on the computer.", "PHONE_LINK_GONE");
const USED = () => ApiError.conflict("A file was already sent with this code. Scan the new QR code on the computer.", "PHONE_LINK_USED");

const hashOf = (link: string) => createHash("sha256").update(link).digest("hex");
const secondsLeft = (expiresAt: Date) => Math.max(0, Math.ceil((expiresAt.getTime() - Date.now()) / 1000));

export class PhoneUploadService {
  // ---- The computer (signed in) ------------------------------------------------------------------------------------------------------
  static async create(tenantId: string, userId: string) {
    const link = randomBytes(32).toString("hex");
    const made = await PhoneUpload.create({
      tenantId: new Types.ObjectId(tenantId),
      userId: new Types.ObjectId(userId),
      linkHash: hashOf(link),
      expiresAt: new Date(Date.now() + PHONE_UPLOAD_SECONDS * 1000),
    });
    return { id: made._id.toString(), link, expiresInSeconds: PHONE_UPLOAD_SECONDS };
  }

  /** The asker's own live code, or GONE (MongoDB's clean-up runs late, so the time is checked here too). */
  private static mine(tenantId: string, userId: string, id: string) {
    return { _id: id, tenantId: new Types.ObjectId(tenantId), userId: new Types.ObjectId(userId), expiresAt: { $gt: new Date() } };
  }

  static async status(tenantId: string, userId: string, id: string) {
    const found = await PhoneUpload.findOne(PhoneUploadService.mine(tenantId, userId, id)).select("-data").lean();
    if (!found) throw GONE();
    return {
      status: found.status,
      expiresInSeconds: secondsLeft(found.expiresAt),
      file: found.status === "uploaded" ? { name: found.fileName!, contentType: found.contentType!, size: found.size! } : null,
    };
  }

  static async file(tenantId: string, userId: string, id: string) {
    const found = await PhoneUpload.findOne({ ...PhoneUploadService.mine(tenantId, userId, id), status: "uploaded" }).lean();
    if (!found?.data) throw GONE();
    return { buffer: await fileBytes(null, found.data), fileName: found.fileName!, contentType: found.contentType! };
  }

  /** Closing the window kills the code; closing it twice is fine. */
  static async close(tenantId: string, userId: string, id: string) {
    await PhoneUpload.deleteOne({ _id: id, tenantId: new Types.ObjectId(tenantId), userId: new Types.ObjectId(userId) });
  }

  // ---- The phone (no sign-in: the link of the QR code is the proof, so it is found across schools) ------------------------------------
  private static async byLink(link: string) {
    if (!/^[a-f0-9]{64}$/.test(link)) throw GONE();
    const found = await PhoneUpload.findOne({ linkHash: hashOf(link), expiresAt: { $gt: new Date() } })
      .select("-data")
      .setOptions(ALL_TENANTS)
      .lean();
    if (!found) throw GONE();
    return found;
  }

  static async look(link: string) {
    const found = await PhoneUploadService.byLink(link);
    const school = await Tenant.findById(found.tenantId).select("name").lean();
    return { status: found.status, schoolName: school?.name ?? "", expiresInSeconds: secondsLeft(found.expiresAt) };
  }

  static async receive(link: string, file: { buffer: Buffer; originalname: string } | undefined) {
    const found = await PhoneUploadService.byLink(link);
    if (found.status !== "waiting") throw USED();
    if (await isFeatureOff(found.tenantId, "photoUpload")) throw FEATURE_OFF();
    const sent = file?.buffer ?? Buffer.alloc(0);
    const contentType = diaryFileType(sent);
    const buffer = contentType === "application/pdf" ? await compressPdf(sent) : sent;
    if (buffer.length > MAX_DIARY_FILE_BYTES) throw TOO_BIG();
    // One file a code: the status is part of the filter, so of two sends at once only one is taken.
    const taken = await PhoneUpload.updateOne(
      { _id: found._id, tenantId: found.tenantId, status: "waiting" },
      { $set: { status: "uploaded", data: buffer, contentType, size: buffer.length, fileName: diaryFileName(file!.originalname) } }
    );
    if (taken.modifiedCount === 0) throw USED();
    return { status: "uploaded" as const };
  }
}
