import type { FieldMode } from "./studentFields";

/**
 * The usual details of a staff member the school decides about (Staff > Manage fields): needed, optional or not asked. The same list as the
 * server's `STAFF_DETAILS` (backend/src/main/staff/constants.ts). The name and the role are always asked (2026-12-22: the mobile number
 * is a detail like the rest), so they are not here.
 */
export const STAFF_DETAILS = [
  { key: "mobile", label: "Mobile number", group: "Personal" },
  { key: "gender", label: "Gender", group: "Personal" },
  { key: "dateOfBirth", label: "Date of birth", group: "Personal" },
  { key: "email", label: "Email", group: "Personal" },
  { key: "address", label: "House and street", group: "Address" },
  { key: "city", label: "City or village", group: "Address" },
  { key: "state", label: "State", group: "Address" },
  { key: "pincode", label: "PIN code", group: "Address" },
  { key: "designation", label: "Designation", group: "Job" },
  { key: "employeeCode", label: "Employee code", group: "Job" },
  { key: "joiningDate", label: "Joining date", group: "Job" },
] as const;
export type StaffDetailKey = (typeof STAFF_DETAILS)[number]["key"];
export type StaffFieldRules = Record<StaffDetailKey, FieldMode>;

/** A new school asks every detail and needs none (as Add staff always did). */
export const DEFAULT_STAFF_RULES: StaffFieldRules = Object.fromEntries(STAFF_DETAILS.map((d) => [d.key, "optional"])) as StaffFieldRules;

/** Where a field of the school's own of its staff shows, for the sentences of the field dialog. */
export const STAFF_WORDS = { where: "Add staff", form: "Add staff", who: "staff" };

/** The names a school's own field of its staff cannot take (the server's `STAFF_FIELD_NAMES`). */
const RESERVED = new Map<string, string>(
  [...STAFF_DETAILS.map((d) => d.label), "Name", "Mobile", "Mobile number", "Role", "Subjects", "Username", "Password", "Login", "Status"].map((n) => [n.toLowerCase(), n])
);
export const staffFieldNamed = (name: string): string | undefined => RESERVED.get(name.trim().replace(/\s+/g, " ").toLowerCase());
