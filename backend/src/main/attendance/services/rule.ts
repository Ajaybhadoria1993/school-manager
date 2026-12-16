import { ApiError } from "../../../utils/ApiError";
import { isFeatureOff } from "../../features/services/featureAccess.service";
import { Tenant } from "../../tenants/models/Tenant";
import { AttendanceQr } from "../models/AttendanceQr";
import { USUAL_RULE, type AttendanceRule } from "./selfMark";

/** The school and branch a record of the school (its own, or a medium's or branch's side) belongs to. */
export async function placeOf(tenantId: string) {
  const here = await Tenant.findById(tenantId).select("name parentTenantId branch").lean();
  if (!here) throw ApiError.notFound("School not found", "TENANT_NOT_FOUND");
  const root = here.parentTenantId ? await Tenant.findById(here.parentTenantId).select("name").lean() : here;
  return { rootId: (here.parentTenantId ?? here._id).toString(), schoolName: root?.name ?? here.name, branchKey: here.branch?.key ?? "main", branchName: here.branch?.name ?? null };
}

/** How this side's teachers and staff mark their attendance (its branch's choice, kept with its QR; the button until the school chooses). */
export async function attendanceRule(tenantId: string): Promise<AttendanceRule> {
  const place = await placeOf(tenantId);
  const qr = await AttendanceQr.findOne({ tenantId: place.rootId, branchKey: place.branchKey }).select("method scanOut").lean();
  // With the QR switched off for the school, the button is the way, or nobody could mark themselves present.
  const off = qr?.method === "qr" && (await isFeatureOff(place.rootId, "qrAttendance"));
  return { method: off ? "button" : (qr?.method ?? USUAL_RULE.method), scanOut: qr?.scanOut ?? USUAL_RULE.scanOut };
}
