import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import type { CustomFieldDef } from "../../students/constants";
import { customIssues } from "../../students/schemas/students.schemas";
import { DEFAULT_STAFF_RULES, STAFF_DETAILS, type StaffDetailKey, type StaffFieldRules } from "../constants";
import { StaffSettings } from "../models/StaffSettings";
import type { UpdateStaffSettingsInput } from "../schemas/staff.schemas";
import { cleanAnswers, type CleanAnswers } from "./teacherSettings.service";

export interface StaffSettingsDto {
  /** What Add staff needs of each usual detail (needed, optional or not asked): the details not decided are optional. */
  fields: StaffFieldRules;
  customFields: CustomFieldDef[];
}

/** The part of a person's input the usual details are read from (the same for a new person and for a change). */
export interface StaffDetailInput {
  mobile?: unknown;
  gender?: unknown;
  dateOfBirth?: unknown;
  email?: unknown;
  address?: { line1?: unknown; city?: unknown; state?: unknown; pincode?: unknown };
  designation?: unknown;
  employeeCode?: unknown;
  joiningDate?: unknown;
}

/** Where a usual detail is in what Add staff or Change staff sends, and what is said when a needed one is empty. */
const PROBES: Record<StaffDetailKey, { path: string; value: (i: StaffDetailInput) => unknown; message: string }> = {
  mobile: { path: "mobile", value: (i) => i.mobile, message: "Enter the mobile number" },
  gender: { path: "gender", value: (i) => i.gender, message: "Choose the gender" },
  dateOfBirth: { path: "dateOfBirth", value: (i) => i.dateOfBirth, message: "Enter the date of birth" },
  email: { path: "email", value: (i) => i.email, message: "Enter the email" },
  address: { path: "address.line1", value: (i) => i.address?.line1, message: "Enter the house and street" },
  city: { path: "address.city", value: (i) => i.address?.city, message: "Enter the city or village" },
  state: { path: "address.state", value: (i) => i.address?.state, message: "Choose the state" },
  pincode: { path: "address.pincode", value: (i) => i.address?.pincode, message: "Enter the PIN code" },
  designation: { path: "designation", value: (i) => i.designation, message: "Enter the designation" },
  employeeCode: { path: "employeeCode", value: (i) => i.employeeCode, message: "Enter the employee code" },
  joiningDate: { path: "joiningDate", value: (i) => i.joiningDate, message: "Enter the joining date" },
};

export class StaffSettingsService {
  /** The school's settings, with the usual for everything it has not decided (one read). */
  static async get(tenantId: string): Promise<StaffSettingsDto> {
    const doc = await StaffSettings.findOne({ tenantId }).lean();
    const fields = { ...DEFAULT_STAFF_RULES };
    for (const f of doc?.fields ?? []) if (f.key in fields) fields[f.key] = f.mode;
    const customFields = (doc?.customFields ?? []).map((f) => ({ key: f.key, label: f.label, type: f.type, options: [...(f.options ?? [])], mode: f.mode }));
    return { fields, customFields };
  }

  /**
   * Changes what is sent: the needs of the usual details listed (the others stay) and/or the school's own fields (the whole list: a field
   * left out is deleted, its answers stay on the records, unseen; a field keeps its kind). One document per school, made on the first change.
   */
  static async update(tenantId: string, userId: string | null, input: UpdateStaffSettingsInput): Promise<StaffSettingsDto> {
    const school = new Types.ObjectId(tenantId);
    const current = await StaffSettingsService.get(tenantId);
    const set: Record<string, unknown> = { updatedBy: userId ? new Types.ObjectId(userId) : null };
    if (input.fields) {
      const rules = { ...current.fields, ...input.fields } as StaffFieldRules;
      set.fields = STAFF_DETAILS.map((d) => ({ key: d.key, mode: rules[d.key] }));
    }
    if (input.customFields) {
      const changedKind = input.customFields.flatMap((f, i) => {
        const before = current.customFields.find((c) => c.key === f.key);
        return before && before.type !== f.type ? [{ path: `customFields.${i}.type`, message: "A field keeps its kind: add a new field for another kind" }] : [];
      });
      if (changedKind.length > 0) throw ApiError.badRequest("Validation failed", "VALIDATION_ERROR", changedKind);
      set.customFields = input.customFields;
    }
    await StaffSettings.updateOne({ tenantId: school }, { $set: set, $setOnInsert: { tenantId: school } }, { upsert: true, runValidators: true });
    return StaffSettingsService.get(tenantId);
  }

  /**
   * Holds a person to what the school needs: a needed detail that is **sent** cannot be empty, and the school's own fields, when the answers
   * are sent, are judged (a new person answers every needed one; a change cannot clear one). Add staff and Change staff send every box; a
   * quick add with only a few details (a driver's app login) is not held to the rest. Returns the answers ready to keep. Nothing is written.
   */
  static async check(tenantId: string, input: StaffDetailInput & { custom?: unknown }, kind: "admit" | "change"): Promise<CleanAnswers> {
    const { fields, customFields } = await StaffSettingsService.get(tenantId);
    const missing = STAFF_DETAILS.filter((d) => fields[d.key] === "required").flatMap((d) => {
      const probe = PROBES[d.key];
      const value = probe.value(input);
      return value === null || (typeof value === "string" && value.trim() === "") ? [{ path: probe.path, message: probe.message }] : [];
    });
    if (missing.length > 0) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", missing);
    if (input.custom === undefined) return { set: {}, clear: [] };
    const issues = customIssues(input.custom, customFields, kind);
    if (issues.length > 0) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", issues.map((i) => ({ path: i.path.join("."), message: i.message })));
    return cleanAnswers(input.custom);
  }
}
