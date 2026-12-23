import type { CustomFieldDef, FieldMode } from "../constants/studentFields";
import { DEFAULT_STAFF_RULES, STAFF_DETAILS, type StaffDetailKey, type StaffFieldRules } from "../constants/staffFields";
import type { StaffSettings } from "../types";

/**
 * Staff > Manage fields, what the page holds before Save: what Add staff asks of each usual detail (`rules`) and the school's own fields
 * (`custom`). A detail is told apart by its key, an own field by its `c_` key.
 */
export interface StaffFieldsDraft {
  rules: StaffFieldRules;
  custom: CustomFieldDef[];
}

const RULE_KEYS = new Set<string>(STAFF_DETAILS.map((d) => d.key));
const isRule = (key: string): key is StaffDetailKey => RULE_KEYS.has(key);

export const staffDraftOf = (settings: StaffSettings): StaffFieldsDraft => ({ rules: { ...DEFAULT_STAFF_RULES, ...settings.fields }, custom: settings.customFields });

/** A new school's form; the school's own fields stay, not asked. */
export const defaultStaffDraft = (custom: CustomFieldDef[]): StaffFieldsDraft => ({
  rules: DEFAULT_STAFF_RULES,
  custom: custom.map((f) => (f.mode === "hidden" ? f : { ...f, mode: "hidden" as const })),
});

export const sameStaffDraft = (a: StaffFieldsDraft, b: StaffFieldsDraft) => JSON.stringify([a.rules, a.custom]) === JSON.stringify([b.rules, b.custom]);

export const staffModeOf = (draft: StaffFieldsDraft, key: string): FieldMode => (isRule(key) ? draft.rules[key] : (draft.custom.find((f) => f.key === key)?.mode ?? "hidden"));

/** A yes / no tick is never mandatory. */
const tidyField = (field: CustomFieldDef): CustomFieldDef => (field.type === "yesNo" && field.mode === "required" ? { ...field, mode: "optional" } : field);

function withMode(draft: StaffFieldsDraft, key: string, mode: FieldMode): StaffFieldsDraft {
  if (isRule(key)) return { ...draft, rules: { ...draft.rules, [key]: mode } };
  return { ...draft, custom: draft.custom.map((f) => (f.key === key ? tidyField({ ...f, mode }) : f)) };
}

/** The form asks a detail or does not. Not asked, it is not mandatory either. */
export function setStaffAsked(draft: StaffFieldsDraft, key: string, asked: boolean): StaffFieldsDraft {
  const now = staffModeOf(draft, key);
  return withMode(draft, key, asked ? (now === "hidden" ? "optional" : now) : "hidden");
}

export const setStaffRequired = (draft: StaffFieldsDraft, key: string, required: boolean) => withMode(draft, key, required ? "required" : "optional");

export const addStaffCustom = (draft: StaffFieldsDraft, field: CustomFieldDef): StaffFieldsDraft => ({ ...draft, custom: [...draft.custom, tidyField(field)] });
export const editStaffCustom = (draft: StaffFieldsDraft, field: CustomFieldDef): StaffFieldsDraft => ({ ...draft, custom: draft.custom.map((f) => (f.key === field.key ? tidyField(field) : f)) });
export const removeStaffCustom = (draft: StaffFieldsDraft, key: string): StaffFieldsDraft => ({ ...draft, custom: draft.custom.filter((f) => f.key !== key) });
