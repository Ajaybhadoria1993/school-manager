import { createHmac, randomInt, timingSafeEqual } from "crypto";
import { env } from "../../../config/env";
import { ApiError } from "../../../utils/ApiError";
import { generateToken, hashToken, hashUnusablePassword } from "../../../utils/authUtils";
import { logger } from "../../../utils/logger";
import { isWhatsAppConfigured, sendWhatsAppCode } from "../../../utils/whatsapp";
import { isDuplicateKey } from "../../academics/services/shared";
import { buildSession, type SessionPayload } from "../../auth/services/auth.service";
import type { SessionMeta } from "../../auth/services/token.service";
import { Guardian, type IGuardian } from "../../students/models/Guardian";
import { User } from "../../users/models/User";
import { OTP } from "../constants";
import { ParentOtp, type IParentOtp } from "../models/ParentOtp";
import { ParentAccess, type ParentPlace, type ParentSchoolDto } from "./parentAccess.service";

export interface OtpSentDto {
  expiresInSeconds: number;
  resendAfterSeconds: number;
  /** The code itself, only on a development or test server that sent nothing: no WhatsApp set up, or a fixed test code. */
  devOtp?: string;
}

/** Signed in, or (the number has several schools) the schools to choose from. */
export type ParentSignInDto = ({ chooseSchool: false } & SessionPayload) | { chooseSchool: true; selectionToken: string; schools: ParentSchoolDto[] };

const NOT_ASKED = () => ApiError.badRequest("Ask for a code first.", "OTP_NOT_ASKED");
const EXPIRED = () => ApiError.badRequest("This code has expired. Please ask for a new one.", "OTP_EXPIRED");
const INVALID = () => ApiError.badRequest("That code is not right. Please check and try again.", "OTP_INVALID");
const LOCKED = () => new ApiError(429, "Too many wrong codes. Please ask for a new one.", undefined, "OTP_LOCKED");
const TOO_SOON = (seconds: number) =>
  new ApiError(429, `Please wait ${seconds} seconds before asking for another code.`, { retryAfterSeconds: seconds }, "OTP_TOO_SOON");
const LIMIT = () => new ApiError(429, "Too many codes asked for this number. Please try again after 10 minutes.", undefined, "OTP_LIMIT");
const SELECTION_EXPIRED = () => ApiError.badRequest("Please sign in again.", "SELECTION_EXPIRED");
const SCHOOL_NOT_AVAILABLE = () => ApiError.forbidden("That school is not open to this mobile number.", "SCHOOL_NOT_AVAILABLE");

/** The codes being handed to WhatsApp now (`queueSend`). */
const inFlight = new Set<Promise<void>>();

/** A school a signed-in parent's number opens; `current` is the one they are in now. */
export type MySchoolDto = ParentSchoolDto & { current: boolean };

const inSeconds = (from: Date, seconds: number) => new Date(from.getTime() + seconds * 1000);

/** With a key the database does not hold: six digits alone could be found from their plain hash. */
const hashCode = (mobile: string, code: string) => createHmac("sha256", env.jwtSecret).update(`parent-otp:${mobile}:${code}`).digest("hex");
const sameHash = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * The parent app's sign-in (2026-12-01, the owner: "jaisi Medi Arogya mein hai"): the mobile number a school registered, a 6 digit code on
 * WhatsApp, and a session of the school where a child of theirs studies now. A number with several such schools chooses one. There is no
 * password anywhere, and no website: see AuthService.login and TokenService.rotate.
 */
export class ParentAuthService {
  /** Sends a code to a registered number. `again`: the app's Resend, which needs a code asked for before. */
  static async sendCode(mobile: string, { again = false }: { again?: boolean } = {}): Promise<OtpSentDto> {
    // The store reviewer's demo number (env.parentReview): a code the owner gave them, nothing sent. Every limit below still holds.
    const reviewCode = env.parentReview.mobile === mobile ? env.parentReview.otp : "";
    if (!reviewCode && !isWhatsAppConfigured() && env.isProduction) {
      throw new ApiError(503, "Sign-in codes cannot be sent right now. Please try again later.", undefined, "OTP_UNAVAILABLE");
    }
    const before = await ParentOtp.findOne({ mobile }).lean();
    if (again && !before) throw NOT_ASKED();
    const registered = (await ParentAccess.placesOf(mobile)).length > 0;

    const testCode = env.isProduction ? "" : env.parentTestOtp;
    const code = reviewCode || testCode || String(randomInt(0, 1_000_000)).padStart(6, "0");
    const id = await ParentAuthService.keep(mobile, code, before);

    if (reviewCode) return { expiresInSeconds: OTP.ttlSeconds, resendAfterSeconds: OTP.resendAfterSeconds };

    // A number no school has gets the very same answer, and the same limits (the record above), but no message and a code nobody knows: the
    // answer must not tell anyone which numbers are parents'. A test server shows a code in both cases; the one for this number opens nothing.
    if (!registered) logger.info(`A sign-in code was asked for ...${mobile.slice(-4)}, which is no parent's: nothing is sent`);
    if (testCode || !isWhatsAppConfigured()) {
      if (registered) logger.info(`Parent app sign-in code for ${mobile}: ${code} (test server, nothing was sent on WhatsApp)`);
      return { expiresInSeconds: OTP.ttlSeconds, resendAfterSeconds: OTP.resendAfterSeconds, devOtp: code };
    }
    if (!registered) return { expiresInSeconds: OTP.ttlSeconds, resendAfterSeconds: OTP.resendAfterSeconds };
    // Sent after the answer: waiting for WhatsApp (a second or more) would be the one thing that tells a registered number from the others.
    ParentAuthService.queueSend(mobile, code, id);
    return { expiresInSeconds: OTP.ttlSeconds, resendAfterSeconds: OTP.resendAfterSeconds };
  }

  /**
   * Sends the code on WhatsApp without the request waiting for it, and never says it failed: an answer that did would tell a registered number
   * from the others. A code nobody received is no use, so on failure it goes, it is not counted, and another can be asked for at once (the
   * person simply asks again; the app's Resend does).
   */
  private static queueSend(mobile: string, code: string, id: IParentOtp["_id"]): void {
    const job: Promise<void> = sendWhatsAppCode(mobile, code)
      .catch(async (err) => {
        logger.error(`Could not send a parent's sign-in code to ...${mobile.slice(-4)}`, err);
        // Only this very code: one asked for since is not touched.
        await ParentOtp.updateOne({ _id: id, codeHash: hashCode(mobile, code) }, { $set: { codeHash: null, sentAt: new Date(0) }, $inc: { sends: -1 } });
      })
      .catch((err) => logger.error("Could not undo a sign-in code that was not sent", err))
      .finally(() => inFlight.delete(job));
    inFlight.add(job);
  }

  /** Resolves once every code started by `sendCode` has been handed to WhatsApp, or has failed and been undone (tests wait on this). */
  static async idle(): Promise<void> {
    await Promise.all([...inFlight]);
  }

  /** Records the new code (the one before stops working), within the limits on asking. Two requests at once make one code. */
  private static async keep(mobile: string, code: string, before: IParentOtp | null): Promise<IParentOtp["_id"]> {
    const now = new Date();
    const newWindow = !before || now.getTime() - before.windowStartedAt.getTime() >= OTP.windowSeconds * 1000;
    if (before) {
      if (!newWindow && before.sends >= OTP.sendsPerWindow) throw LIMIT();
      const wait = Math.ceil((inSeconds(before.sentAt, OTP.resendAfterSeconds).getTime() - now.getTime()) / 1000);
      if (wait > 0) throw TOO_SOON(wait);
    }
    const windowStartedAt = newWindow ? now : before.windowStartedAt;
    const expiresAt = inSeconds(now, OTP.ttlSeconds);
    const record = {
      codeHash: hashCode(mobile, code),
      selectionHash: null,
      expiresAt,
      attempts: 0,
      sends: newWindow ? 1 : before.sends + 1,
      windowStartedAt,
      sentAt: now,
      purgeAt: new Date(Math.max(expiresAt.getTime(), inSeconds(windowStartedAt, OTP.windowSeconds).getTime())),
    };
    if (!before) {
      try {
        return (await ParentOtp.create({ mobile, ...record }))._id;
      } catch (err) {
        if (isDuplicateKey(err)) throw TOO_SOON(OTP.resendAfterSeconds);
        throw err;
      }
    }
    // Only if nothing was sent since it was read.
    const kept = await ParentOtp.updateOne({ _id: before._id, sentAt: before.sentAt }, { $set: record });
    if (kept.modifiedCount === 0) throw TOO_SOON(OTP.resendAfterSeconds);
    return before._id;
  }

  /** The code typed: a session, or the schools to choose from. */
  static async verify(mobile: string, otp: string, meta: SessionMeta): Promise<ParentSignInDto> {
    // The try is counted first, in one step, so many tries at once cannot pass the limit.
    const record = await ParentOtp.findOneAndUpdate(
      { mobile, codeHash: { $ne: null }, expiresAt: { $gt: new Date() }, attempts: { $lt: OTP.maxAttempts } },
      { $inc: { attempts: 1 } },
      { new: true }
    ).lean();
    if (!record) {
      const live = await ParentOtp.exists({ mobile, codeHash: { $ne: null }, expiresAt: { $gt: new Date() } });
      throw live ? LOCKED() : EXPIRED();
    }
    if (!sameHash(record.codeHash as string, hashCode(mobile, otp))) throw INVALID();
    // Used now, once.
    const used = await ParentOtp.updateOne({ _id: record._id, codeHash: record.codeHash }, { $set: { codeHash: null } });
    if (used.modifiedCount === 0) throw EXPIRED();

    const places = await ParentAccess.placesOf(mobile);
    // A code shown to a number that is no parent's (a test server) is "not right", like any wrong code: never "not registered".
    if (places.length === 0) throw INVALID();
    if (places.length === 1) {
      await ParentOtp.deleteOne({ _id: record._id });
      return ParentAuthService.signIn(places[0], meta);
    }
    const selectionToken = generateToken();
    const expiresAt = inSeconds(new Date(), OTP.ttlSeconds);
    await ParentOtp.updateOne({ _id: record._id }, { $set: { selectionHash: hashToken(selectionToken), expiresAt, purgeAt: expiresAt } });
    return { chooseSchool: true, selectionToken, schools: places.map((p) => p.school) };
  }

  /** The school chosen after the code, from the ones the number still opens. */
  static async selectSchool(selectionToken: string, tenantId: string, meta: SessionMeta): Promise<ParentSignInDto> {
    const record = await ParentOtp.findOne({ selectionHash: hashToken(selectionToken), expiresAt: { $gt: new Date() } }).lean();
    if (!record) throw SELECTION_EXPIRED();
    const place = (await ParentAccess.placesOf(record.mobile)).find((p) => p.school.tenantId === tenantId);
    if (!place) throw SCHOOL_NOT_AVAILABLE();
    // The choice works once.
    const claimed = await ParentOtp.findOneAndDelete({ _id: record._id, selectionHash: record.selectionHash });
    if (!claimed) throw SELECTION_EXPIRED();
    return ParentAuthService.signIn(place, meta);
  }

  /**
   * The schools the signed-in parent's own number opens (2026-12-20: a parent with children in two schools moves between them in the app).
   * The number is read from their guardian record, never taken from the request: a school that changes it signs them out at once
   * (GuardianService.update), so a session never outlives the number its code was sent to.
   */
  static async mySchools(tenantId: string, userId: string): Promise<MySchoolDto[]> {
    return (await ParentAuthService.myPlaces(tenantId, userId)).map((p) => ({ ...p.school, current: p.school.tenantId === tenantId }));
  }

  /** A session of another of those schools, without a new code. The session asked from is left for the app to sign out. */
  static async switchSchool(tenantId: string, userId: string, to: string, meta: SessionMeta): Promise<ParentSignInDto> {
    const place = (await ParentAuthService.myPlaces(tenantId, userId)).find((p) => p.school.tenantId === to);
    if (!place) throw SCHOOL_NOT_AVAILABLE();
    return ParentAuthService.signIn(place, meta);
  }

  private static async myPlaces(tenantId: string, userId: string): Promise<ParentPlace[]> {
    const guardian = await Guardian.findOne({ tenantId, userId }).select("mobile").lean();
    return guardian?.mobile ? ParentAccess.placesOf(guardian.mobile) : [];
  }

  private static async signIn({ guardian }: ParentPlace, meta: SessionMeta): Promise<ParentSignInDto> {
    const user = await ParentAuthService.accountOf(guardian);
    const now = new Date();
    await Promise.all([
      User.updateOne({ _id: user._id }, { $set: { lastLoginAt: now } }),
      Guardian.updateOne({ _id: guardian._id, tenantId: guardian.tenantId }, { $set: { mobileVerifiedAt: now } }),
    ]);
    return { chooseSchool: false, ...(await buildSession(user, meta)) };
  }

  /**
   * The guardian's account (Guardian.userId), which the parent API and the notifications go by: made at their first sign-in; one made before
   * (a username the school once gave) is used again. It is named and numbered like the guardian, and has no password of anybody's.
   */
  private static async accountOf(guardian: IGuardian) {
    const school = guardian.tenantId;
    const current = guardian.userId
      ? await User.findOneAndUpdate(
          { _id: guardian.userId, role: "parent", tenantId: school },
          { $set: { name: guardian.name, phone: guardian.mobile, isActive: true } },
          { new: true }
        )
      : null;
    if (current) return current;

    // A random password nobody knows (the field is required, and a parent cannot sign in with one).
    const made = await User.create({ name: guardian.name, phone: guardian.mobile, passwordHash: await hashUnusablePassword(), role: "parent", tenantId: school });
    // Only if the guardian still has the account (or none) read above: two sign-ins at once keep one.
    const linked = await Guardian.updateOne({ _id: guardian._id, tenantId: school, userId: guardian.userId }, { $set: { userId: made._id } });
    if (linked.modifiedCount === 1) return made;
    await User.deleteOne({ _id: made._id });
    const kept = await Guardian.findOne({ _id: guardian._id, tenantId: school }).select("userId").lean();
    const user = kept?.userId ? await User.findById(kept.userId) : null;
    if (!user) throw SELECTION_EXPIRED();
    return user;
  }
}
