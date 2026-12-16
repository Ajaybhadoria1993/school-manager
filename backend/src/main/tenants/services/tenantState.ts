import { Types } from "mongoose";
import { ONBOARDING_STEP_COUNT } from "../constants";
import { disabledFeaturesOf } from "../../features/services/featureAccess.service";
import { Tenant, type ApprovalStatus, type ITenant, type OnboardingStatus } from "../models/Tenant";

export interface OnboardingProgress {
  status: OnboardingStatus;
  /** The next step to do, 1-based (1..ONBOARDING_STEP_COUNT). */
  currentStep: number;
  completedSteps: number[];
  submittedAt: string | null;
  resubmittedCount: number;
}

/** What the signed-in user's session says about their school (null for the super admin). */
export interface TenantState {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  approvalStatus: ApprovalStatus;
  onboarding: OnboardingProgress;
  /** Only while the school is rejected: why, so the admin knows what to fix. */
  rejectionReason: string | null;
  /** The sides the school's administrator can move between (English Medium, Hindi Medium); empty when there is nothing to switch. */
  mediums: { id: string; label: string }[];
  /** Features switched off for this school (features/catalog.ts): the apps grey them out. */
  disabledFeatures: string[];
  /** Only for the administrator of an approved school: how its subscription stands (docs/subscription.md). */
  subscription?: { state: "free" | "paid" | "due"; plan: "free" | "monthly" | "yearly"; validTill: string; daysLeft: number; warn: boolean };
}

type TenantLike = Pick<ITenant, "_id" | "name" | "slug" | "isActive" | "approvalStatus" | "onboarding" | "review">;

export function toOnboardingProgress(tenant: Pick<ITenant, "onboarding">): OnboardingProgress {
  const o = tenant.onboarding;
  return {
    status: o?.status ?? "NOT_STARTED",
    currentStep: Math.min(Math.max(o?.currentStep ?? 1, 1), ONBOARDING_STEP_COUNT),
    completedSteps: [...(o?.completedSteps ?? [])].sort((a, b) => a - b),
    submittedAt: o?.submittedAt ? o.submittedAt.toISOString() : null,
    resubmittedCount: o?.resubmittedCount ?? 0,
  };
}

export function toTenantState(tenant: TenantLike): TenantState {
  return {
    id: tenant._id.toString(),
    name: tenant.name,
    slug: tenant.slug,
    isActive: tenant.isActive,
    approvalStatus: tenant.approvalStatus,
    onboarding: toOnboardingProgress(tenant),
    rejectionReason: tenant.approvalStatus === "rejected" ? (tenant.review?.rejectionReason ?? null) : null,
    mediums: [],
    disabledFeatures: [],
  };
}

export async function loadTenantState(tenantId: Types.ObjectId | null | undefined): Promise<TenantState | null> {
  if (!tenantId) return null;
  const tenant = await Tenant.findById(tenantId).select("name slug isActive approvalStatus onboarding review").lean();
  return tenant ? { ...toTenantState(tenant), disabledFeatures: await disabledFeaturesOf(tenant._id) } : null;
}
