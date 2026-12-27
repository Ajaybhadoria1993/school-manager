import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { isFeatureOff } from "../../features/services/featureAccess.service";
import { Tenant } from "../../tenants/models/Tenant";
import { clockToMinutes, minutesToClock } from "../../timetable/time";
import { DEFAULT_REPORT_TIME } from "../constants";

export interface WhatsAppAccess {
  /** The super admin gave this school WhatsApp messages. Without it nothing else counts. */
  allowed: boolean;
  /** The school's own switch: on from the start, the school may turn it off. */
  enabled: boolean;
}

/** What the school's administrator sees and sets. */
export interface WhatsAppSettings extends WhatsAppAccess {
  /** `mobile` null: no report. `time`: "11:00", India. */
  staffReport: { mobile: string | null; time: string };
}

const NOT_ALLOWED = () => ApiError.forbidden("WhatsApp messages have not been turned on for your school. Ask EduCentrex to turn them on.", "WHATSAPP_NOT_ALLOWED");

const NOT_FOUND = () => ApiError.notFound("School not found", "NOT_FOUND");

const toAccess = (whatsapp?: { allowed?: boolean; enabled?: boolean } | null): WhatsAppAccess => ({
  allowed: whatsapp?.allowed === true,
  enabled: whatsapp?.enabled !== false,
});

/** Both switches live on the school's own record: every medium and branch of a school goes by it. */
async function rootOf(tenantId: string | Types.ObjectId) {
  const record = await Tenant.findById(tenantId).select("name parentTenantId whatsapp approvalStatus isActive").lean();
  if (!record?.parentTenantId) return record;
  return Tenant.findById(record.parentTenantId).select("name parentTenantId whatsapp approvalStatus isActive").lean();
}

export class WhatsAppAccessService {
  static async get(tenantId: string): Promise<WhatsAppAccess> {
    const school = await rootOf(tenantId);
    if (!school) throw NOT_FOUND();
    return toAccess(school.whatsapp);
  }

  static async settings(tenantId: string): Promise<WhatsAppSettings> {
    const school = await rootOf(tenantId);
    if (!school) throw NOT_FOUND();
    const report = school.whatsapp?.staffReport;
    return { ...toAccess(school.whatsapp), staffReport: { mobile: report?.mobile ?? null, time: minutesToClock(report?.time ?? DEFAULT_REPORT_TIME) } };
  }

  /** The number the daily staff attendance report goes to (null: stop it), and its time. */
  static async setStaffReport(tenantId: string, input: { mobile: string | null; time: string }): Promise<WhatsAppSettings> {
    const school = await rootOf(tenantId);
    if (!school) throw NOT_FOUND();
    const time = { "whatsapp.staffReport.time": clockToMinutes(input.time) };
    const update = input.mobile ? { $set: { ...time, "whatsapp.staffReport.mobile": input.mobile } } : { $set: time, $unset: { "whatsapp.staffReport.mobile": 1 } };
    const updated = await Tenant.updateOne({ _id: school._id, "whatsapp.allowed": true }, update);
    if (updated.matchedCount === 0) throw NOT_ALLOWED();
    return WhatsAppAccessService.settings(tenantId);
  }

  /** The school's name when its parents are to be sent WhatsApp messages now, else null. */
  static async sendingAs(tenantId: string | Types.ObjectId): Promise<string | null> {
    const school = await rootOf(tenantId);
    if (!school || school.approvalStatus !== "approved" || !school.isActive) return null;
    const { allowed, enabled } = toAccess(school.whatsapp);
    if (!allowed || !enabled || (await isFeatureOff(school._id, "whatsapp"))) return null;
    return school.name;
  }

  /** The same for a message someone asked for with a button: says why it cannot go. */
  static async mustSendAs(tenantId: string): Promise<string> {
    const name = await WhatsAppAccessService.sendingAs(tenantId);
    if (name) return name;
    const { allowed, enabled } = await WhatsAppAccessService.get(tenantId);
    if (allowed && !enabled) throw ApiError.forbidden("WhatsApp messages are switched off for your school. The school admin can turn them on in Settings > School details.", "WHATSAPP_OFF");
    throw NOT_ALLOWED();
  }

  /** The super admin gives or takes back the feature. The school's own choice is kept for when it is given again. */
  static async setAllowed(tenantId: string, allowed: boolean, actorId: string): Promise<WhatsAppAccess> {
    const current = await Tenant.findById(tenantId).select("parentTenantId approvalStatus").lean();
    if (!current || current.parentTenantId) throw NOT_FOUND();
    if (current.approvalStatus !== "approved") throw ApiError.conflict("Only an approved school can be given WhatsApp messages.", "INVALID_STATE");
    const updated = await Tenant.findByIdAndUpdate(
      tenantId,
      { $set: { "whatsapp.allowed": allowed, "whatsapp.changedAt": new Date(), "whatsapp.changedBy": new Types.ObjectId(actorId) } },
      { new: true }
    )
      .select("whatsapp")
      .lean();
    if (!updated) throw NOT_FOUND();
    return toAccess(updated.whatsapp);
  }

  /** The school's own on/off switch; only a school that was given the feature has one. */
  static async setEnabled(tenantId: string, enabled: boolean): Promise<WhatsAppAccess> {
    const school = await rootOf(tenantId);
    if (!school) throw NOT_FOUND();
    const updated = await Tenant.findOneAndUpdate({ _id: school._id, "whatsapp.allowed": true }, { $set: { "whatsapp.enabled": enabled } }, { new: true })
      .select("whatsapp")
      .lean();
    if (!updated) throw NOT_ALLOWED();
    return toAccess(updated.whatsapp);
  }
}
