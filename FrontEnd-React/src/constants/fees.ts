import type { FeeGroup, PaymentMode, PlanType, StoredMode } from "../types";

/** The ways the yearly fee is paid, in the order offered. */
export const PLAN_TYPES: readonly { value: PlanType; label: string }[] = [
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Every 3 months" },
  { value: "half_yearly", label: "Every 6 months" },
  { value: "once", label: "Once" },
  { value: "custom", label: "Custom" },
];

/** How the fees of a section are paid, in a few words (the sections window, a section's own line under its name). */
export const KIND_WORDS: Record<FeeGroup | "plan", string> = {
  yearly: "Part of the yearly fee, paid in instalments",
  separate: "Each fee with its own due date",
  admission: "Paid once, at admission",
  plan: "The instalments of the yearly fee",
};
/** The kinds a school can add a section of (the instalments are one section only). */
export const SECTION_KINDS: readonly { value: FeeGroup | "plan"; label: string }[] = [
  { value: "yearly", label: "Yearly fee" },
  { value: "separate", label: "Separate fees" },
  { value: "admission", label: "At admission" },
  { value: "plan", label: "Instalments" },
];

/** Names offered while the name of a fee is typed (the school may write any other). */
export const FEE_NAMES: Record<FeeGroup, readonly string[]> = {
  yearly: ["Tuition fee", "School fee", "Annual charges", "Activity fee", "Computer fee", "Library fee"],
  separate: ["Exam fee", "Board exam fee", "Uniform", "Books", "Picnic"],
  admission: ["Registration fee", "Admission fee", "Caution money"],
};

/** More names schools often use, offered with the ones above when a student's own fee is written. */
export const MORE_FEE_NAMES: readonly string[] = ["Lab fee", "Sports fee", "Development fee", "Smart class fee", "ID card"];

/** The most instalments a yearly fee is split into (the server's limit). */
export const MAX_INSTALMENTS = 12;

/** Who may write an earlier day than today on money received or given back (the server refuses everyone else: 2026-12-07, owner). */
export const EARLIER_DAY_ROLES: readonly string[] = ["school_admin", "principal"];

/** How money is taken, in the order offered. */
export const PAYMENT_MODES: readonly { value: PaymentMode; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "cheque", label: "Cheque" },
  { value: "dd", label: "Demand draft" },
  { value: "card", label: "Card" },
  { value: "online", label: "Online transfer" },
];
export const modeLabel = (mode: StoredMode) => (mode === "advance" ? "Advance" : (PAYMENT_MODES.find((m) => m.value === mode)?.label ?? mode));
/** Paid by cheque or demand draft: counted only when the school marks it cleared (2026-12-07, owner). */
export const CLEARED_LATER: readonly PaymentMode[] = ["cheque", "dd"];
export const startCapital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
/** What waits to be cleared, in words: "cheque", "demand draft" or both (`many` for a list's heading). */
export const waitingWords = (modes: readonly string[], many = false) => {
  const s = many ? "s" : "";
  if (!modes.includes("dd")) return `cheque${s}`;
  return modes.includes("cheque") ? `cheque${s} and demand draft${s}` : `demand draft${s}`;
};
/** The same, for the receipts of an account that are still waiting. */
export const waitingIn = (payments: readonly { status: string; mode: string }[], many = false) =>
  waitingWords(payments.filter((p) => p.status === "pending").map((p) => p.mode), many);
