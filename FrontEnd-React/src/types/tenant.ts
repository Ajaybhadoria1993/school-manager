import type { OnboardingProgress, SchoolSteps } from "./onboarding";

/** invited -> onboarding -> pending -> approved (pending -> rejected -> pending on resubmit). */
export type ApprovalStatus = "invited" | "onboarding" | "pending" | "approved" | "rejected";

/** A branch, as the top bar shows it: its address is shown when the pointer rests on it. */
export interface BranchInfo {
  key: string;
  name: string;
  address: string;
}

/** A side of the school: one medium of one branch. `branch` is missing for a school with one branch. */
export interface SchoolSide {
  id: string;
  label: string;
  branch?: BranchInfo;
}

/** How the school's subscription stands, as the administrator's session says it (backend: main/subscription). */
export interface SessionSubscription {
  state: "free" | "paid" | "due";
  /** What covers the school up to validTill. */
  plan: "free" | "monthly" | "yearly";
  validTill: string;
  daysLeft: number;
  /** In the last days, or over: the window at sign-in and the bar say so. */
  warn: boolean;
  /** A plan of the other kind is paid for behind the running one. */
  change?: { running: "monthly" | "yearly"; next: "monthly" | "yearly"; on: string };
  /** Students added after a yearly plan was paid: how many, what they cost (with GST), the last day to pay, and whether it is past. */
  extra?: { students: number; amount: number; payBy: string; overdue: boolean };
}

/** The signed-in user's school. null for the super admin. */
export interface TenantState {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  approvalStatus: ApprovalStatus;
  onboarding: OnboardingProgress;
  /** Only while the school is rejected. */
  rejectionReason: string | null;
  /** The sides the school's administrator can move between (English Medium, Hindi Medium). Empty when there is nothing to switch. */
  mediums?: SchoolSide[];
  /** Features the super admin switched off for this school. */
  disabledFeatures?: string[];
  /** Only for the administrator of an approved school: how its subscription stands. */
  subscription?: SessionSubscription;
}

/** One row of the super admin's schools table. */
export interface TenantListItem {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  approvalStatus: ApprovalStatus;
  adminName: string | null;
  adminEmail: string | null;
  contactEmail: string;
  source: "invite" | "signup";
  /** Only while the school is still "invited". */
  inviteExpiresAt: string | null;
  submittedAt: string | null;
  resubmittedCount: number;
  createdAt: string;
}

/** `suspended` is counted on top of the stages: a suspended school is still an approved one. */
export type StatusCounts = Record<ApprovalStatus, number> & { total: number; suspended: number };

export interface SchoolOverview {
  counts: StatusCounts;
  /** Waiting for a decision, longest first. */
  awaiting: TenantListItem[];
  recent: TenantListItem[];
}

/** What the super admin reads before approving or rejecting. */
export interface SchoolReview {
  tenant: TenantListItem;
  steps: SchoolSteps;
  onboarding: OnboardingProgress;
  admin: { name: string; email: string; emailVerifiedAt: string | null } | null;
  review: {
    reviewedAt: string | null;
    reviewedByName: string | null;
    approvedAt: string | null;
    rejectionReason: string | null;
    note: string | null;
  };
  /** The latest time the school was switched off, and back on; null if it never was. */
  suspension: {
    suspendedAt: string;
    suspendedByName: string | null;
    reason: string | null;
    reactivatedAt: string | null;
    reactivatedByName: string | null;
    note: string | null;
  } | null;
  /** WhatsApp messages: what the super admin gave, and whether the school has them switched on. */
  whatsapp: WhatsAppAccess;
}

/** A school (or one of its branches) waiting for the super admin to allow a new attendance QR. */
export interface QrRequest {
  id: string;
  schoolName: string;
  branchName: string | null;
  askedAt: string;
  askedBy: string | null;
}

/** `allowed`: the super admin's permission. `enabled`: the school's own switch. */
export interface WhatsAppAccess {
  allowed: boolean;
  enabled: boolean;
}

/** What the school's administrator sees and sets. `staffReport.mobile` null: no report; `time` is "11:00". */
export interface WhatsAppSettings extends WhatsAppAccess {
  staffReport: { mobile: string | null; time: string };
}

/** Returned by invite and resend-invite. */
export interface InviteDelivery {
  inviteExpiresAt: string;
  emailSent: boolean;
  /** Only when the backend is not in production and has no SMTP configured. */
  devInviteLink?: string;
}

/** Returned by POST /tenants/invite. */
export type InviteResult = { tenant: TenantListItem } & InviteDelivery;

export interface InviteSchoolInput {
  schoolName: string;
  contactEmail: string;
}

/** The four decisions the super admin can take on a school. */
export type TenantDecision = "approve" | "reject" | "suspend" | "reactivate";

/** A school's feature switches, as the super admin sees them. */
export interface SchoolFeatures {
  features: { key: string; group: string; label: string; hint: string }[];
  disabled: string[];
}
