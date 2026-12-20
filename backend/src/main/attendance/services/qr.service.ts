import { FEATURE_OFF, isFeatureOff } from "../../features/services/featureAccess.service";
import { randomBytes } from "node:crypto";
import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { clock } from "../../../utils/clock";
import { Notify } from "../../notifications/services/events";
import { StaffMember } from "../../staff/models/StaffMember";
import { Teacher } from "../../staff/models/Teacher";
import { ALL_TENANTS } from "../../tenants/plugins/tenantScope";
import { Tenant } from "../../tenants/models/Tenant";
import { User } from "../../users/models/User";
import { AttendanceQr } from "../models/AttendanceQr";
import { AT_SCHOOL_METRES, assertAtSchool, hasSchoolPin, type Spot } from "./atSchool";
import type { LeftEarly, ScanMark } from "./leaving";
import { placeOf } from "./rule";
import { USUAL_RULE, onlyThisWay, type AttendanceRule } from "./selfMark";
import { StaffAttendanceService } from "./staff.service";
import { TeacherAttendanceService } from "./teacher.service";

const PREFIX = "educentrex-attendance:";
const newCode = () => `${PREFIX}${randomBytes(24).toString("base64url")}`;

export interface QrDto {
  schoolName: string;
  /** Only for a school with branches. */
  branchName: string | null;
  /** Null until the school has made it. */
  code: string | null;
  createdAt: string | null;
  /** When a new QR was asked for and still waits for the super admin; null when none does. */
  newCodeAskedAt: string | null;
  /** Whether marking is tied to the school's map pin, and within how many metres of it. */
  pinSet: boolean;
  withinMetres: number;
  /** How the teachers and staff mark (2026-12-08): the button or this QR; with the QR, whether a later scan is leaving. */
  method: AttendanceRule["method"];
  scanOut: boolean;
}

/** A school (or one of its branches) waiting for the super admin to allow a new QR. */
export interface QrRequestDto {
  id: string;
  schoolName: string;
  branchName: string | null;
  askedAt: string;
  askedBy: string | null;
}

/** The school's attendance QR (2026-12-05, docs/attendance.md > QR): made and printed by the school, scanned by its teachers and staff. */
export class AttendanceQrService {
  static async get(tenantId: string): Promise<QrDto> {
    const place = await placeOf(tenantId);
    const qr = await AttendanceQr.findOne({ tenantId: place.rootId, branchKey: place.branchKey }).lean();
    return {
      schoolName: place.schoolName,
      branchName: place.branchName,
      code: qr?.code ?? null,
      createdAt: qr?.code ? qr.updatedAt.toISOString() : null,
      newCodeAskedAt: qr?.newCodeAskedAt?.toISOString() ?? null,
      pinSet: await hasSchoolPin(tenantId),
      withinMetres: AT_SCHOOL_METRES,
      method: qr?.method ?? USUAL_RULE.method,
      scanOut: qr?.scanOut ?? USUAL_RULE.scanOut,
    };
  }

  /** The school chooses the button or the QR (choosing the QR makes one when there is none yet), and whether a later scan is leaving. */
  static async setRule(tenantId: string, input: AttendanceRule): Promise<QrDto> {
    const place = await placeOf(tenantId);
    await AttendanceQr.updateOne({ tenantId: place.rootId, branchKey: place.branchKey }, { $set: { method: input.method, scanOut: input.scanOut } }, { upsert: true });
    if (input.method === "qr") {
      await AttendanceQr.updateOne({ tenantId: place.rootId, branchKey: place.branchKey, code: null }, { $set: { code: newCode() } });
    }
    return AttendanceQrService.get(tenantId);
  }

  /** The first QR is made at once. A new one in its place is only asked for: the old one works until the super admin approves. */
  static async make(tenantId: string, userId: string): Promise<QrDto> {
    const place = await placeOf(tenantId);
    const mine = { tenantId: place.rootId, branchKey: place.branchKey };
    const qr = await AttendanceQr.findOne(mine).select("code").lean();
    if (!qr?.code) {
      await AttendanceQr.updateOne(mine, { $set: { code: newCode() } }, { upsert: true });
    } else {
      const user = await User.findById(userId).select("name").lean();
      // Asking again changes nothing: the first request stays. `timestamps: false`: updatedAt stays the day the code was made.
      await AttendanceQr.updateOne({ ...mine, newCodeAskedAt: null }, { $set: { newCodeAskedAt: clock.now(), newCodeAskedBy: user?.name ?? null } }, { timestamps: false });
    }
    return AttendanceQrService.get(tenantId);
  }

  /** The super admin's list: every school waiting for a new QR, the longest waiting first. */
  static async requests(): Promise<QrRequestDto[]> {
    const waiting = await AttendanceQr.find({ newCodeAskedAt: { $ne: null } }).setOptions(ALL_TENANTS).sort({ newCodeAskedAt: 1 }).lean();
    const roots = waiting.map((qr) => qr.tenantId);
    const sides = await Tenant.find({ $or: [{ _id: { $in: roots } }, { parentTenantId: { $in: roots } }] }).select("name parentTenantId branch").lean();
    return waiting.map((qr) => {
      const root = sides.find((s) => s._id.equals(qr.tenantId));
      const branch = sides.find((s) => (s._id.equals(qr.tenantId) || s.parentTenantId?.equals(qr.tenantId)) && (s.branch?.key ?? "main") === qr.branchKey)?.branch;
      return { id: qr._id.toString(), schoolName: root?.name ?? "School", branchName: branch?.name ?? null, askedAt: qr.newCodeAskedAt!.toISOString(), askedBy: qr.newCodeAskedBy };
    });
  }

  /** The super admin's answer. Approved, the new code replaces the old one; refused, the old one stays. The school hears either way. */
  static async decide(id: string, approved: boolean): Promise<void> {
    const done = await AttendanceQr.findOneAndUpdate(
      { _id: id, newCodeAskedAt: { $ne: null } },
      { $set: { newCodeAskedAt: null, newCodeAskedBy: null, ...(approved ? { code: newCode() } : {}) } },
      { timestamps: approved }
    ).setOptions(ALL_TENANTS);
    if (!done) throw ApiError.notFound("This request is already answered.", "QR_REQUEST_NOT_FOUND");
    Notify.qrRequestDecided(done.tenantId.toString(), approved);
  }

  /**
   * A teacher or a staff member scanned a code. Only a code of their own school marks anything. Someone who works in two mediums of the
   * branch is marked in both: they came through its one gate.
   */
  static async scan(tenantId: string, user: { userId: string; role: string }, code: string, location?: Spot, early?: LeftEarly): Promise<ScanMark & { schoolName: string; branchName: string | null }> {
    const home = await placeOf(tenantId);
    const qr = await AttendanceQr.findOne({ tenantId: home.rootId, code }).lean();
    if (!qr) throw ApiError.notFound("This is not your school's attendance QR code.", "QR_NOT_YOURS");

    const rootId = new Types.ObjectId(home.rootId);
    const sides = await Tenant.find({ $or: [{ _id: rootId }, { parentTenantId: rootId }] }).select("branch").lean();
    const teaching = user.role === "teacher";
    // The scan marks a teacher's or a staff member's attendance, so it follows that switch too.
    if (await isFeatureOff(home.rootId, teaching ? "teacherAttendance" : "staffAttendance")) throw FEATURE_OFF();
    const userId = new Types.ObjectId(user.userId);
    const mine: string[] = [];
    for (const side of sides.filter((s) => (s.branch?.key ?? "main") === qr.branchKey)) {
      const works = teaching
        ? await Teacher.exists({ tenantId: side._id, userId, isActive: true })
        : await StaffMember.exists({ tenantId: side._id, userId, status: "active", teacherId: null });
      if (works) mine.push(side._id.toString());
    }
    if (mine.length === 0) {
      if (qr.branchKey !== home.branchKey) throw ApiError.forbidden("This is the QR code of another branch of your school.", "QR_OTHER_BRANCH");
      // Their own branch: the attendance below says what is wrong with the login.
      mine.push(tenantId);
    }
    // The branch scans its QR only when it chose the QR (2026-12-08).
    const rule: AttendanceRule = { method: qr.method ?? USUAL_RULE.method, scanOut: qr.scanOut ?? USUAL_RULE.scanOut };
    onlyThisWay(rule, "qr");
    // A picture of the QR can be scanned from anywhere, so the scan is held to the school too (coming and leaving).
    await assertAtSchool(mine[0], location);

    let done: ScanMark | null = null;
    let refused: ApiError | null = null;
    for (const side of mine) {
      try {
        const mark = teaching ? await TeacherAttendanceService.scan(side, user.userId, rule, early) : await StaffAttendanceService.scan(side, user.userId, rule, early);
        done = mark;
        break;
      } catch (error) {
        // One medium may be shut today while the other runs.
        // The question of leaving early is theirs to answer, not another side's to get round.
        if (!(error instanceof ApiError) || error.code === "EARLY_REASON_NEEDED") throw error;
        refused ??= error;
      }
    }
    if (!done) throw refused!;
    const place = await placeOf(mine[0]);
    return { ...done, schoolName: place.schoolName, branchName: place.branchName };
  }
}
