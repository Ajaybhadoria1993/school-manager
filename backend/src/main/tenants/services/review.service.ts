import type { Types } from "mongoose";
import { signOutNow } from "../../../realtime/socket";
import { ApiError } from "../../../utils/ApiError";
import { reportError } from "../../../utils/logger";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { RefreshToken } from "../../auth/models/RefreshToken";
import { DeviceToken } from "../../notifications/models/DeviceToken";
import { ALL_TENANTS } from "../plugins/tenantScope";
import { User } from "../../users/models/User";
import { Tenant, type ITenant } from "../models/Tenant";
import { MediumService } from "./medium.service";
import { assertReadyToApprove } from "./phoneRules";
import { SubscriptionService } from "../../subscription/services/subscription.service";
import { notifySchoolApproved, notifySchoolReactivated, notifySchoolRejected, notifySchoolSuspended } from "./notifications";
import { buildSchoolSteps, type SchoolSteps } from "./schoolDetails";
import { toListItems, type TenantListItem } from "./tenantQueries";
import { toOnboardingProgress, type OnboardingProgress } from "./tenantState";
import { WhatsAppAccessService, type WhatsAppAccess } from "../../whatsapp/services/whatsappAccess.service";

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

const NOT_FOUND = () => ApiError.notFound("School not found", "NOT_FOUND");

/** The school's administrator. They signed up with an email (the invitation or the sign-up link), so one without it is not an administrator. */
async function adminOf(tenantId: ITenant["_id"]) {
  const admin = await User.findOne({ tenantId, role: "school_admin" });
  return admin?.email ? (admin as typeof admin & { email: string }) : null;
}

/** A decision can only be taken on a school that is waiting for one, exactly once. */
async function decide(tenantId: string, update: Record<string, unknown>): Promise<ITenant> {
  const decided = await Tenant.findOneAndUpdate({ _id: tenantId, approvalStatus: "pending" }, { $set: update }, { new: true });
  if (decided) return decided;
  const exists = await Tenant.exists({ _id: tenantId });
  if (!exists) throw NOT_FOUND();
  throw ApiError.conflict("This school is not waiting for a decision (it may already have been decided).", "INVALID_STATE");
}

/**
 * Switches an approved school off or on, exactly once: a second click (or a second super admin) finds it
 * already done. Only an approved school has anything to switch: before that it is simply not live yet.
 */
async function switchActive(tenantId: string, wasActive: boolean, update: Record<string, unknown>, unset: Record<string, 1> = {}): Promise<ITenant> {
  const switched = await Tenant.findOneAndUpdate(
    { _id: tenantId, approvalStatus: "approved", isActive: wasActive },
    { $set: { ...update, isActive: !wasActive }, ...(Object.keys(unset).length ? { $unset: unset } : {}) },
    { new: true }
  );
  if (switched) {
    // A school is switched on or off as one: its other mediums go with it.
    await Tenant.updateMany({ parentTenantId: switched._id }, { $set: { isActive: !wasActive } });
    return switched;
  }
  const current = await Tenant.findById(tenantId).select("approvalStatus").lean();
  if (!current) throw NOT_FOUND();
  throw ApiError.conflict(
    current.approvalStatus !== "approved"
      ? "Only an approved school can be suspended or reactivated."
      : wasActive
        ? "This school is already suspended."
        : "This school is not suspended.",
    "INVALID_STATE"
  );
}

export class ReviewService {
  /** Everything the super admin reads before deciding. */
  static async detail(tenantId: string): Promise<SchoolReview> {
    const tenant = await Tenant.findById(tenantId);
    if (!tenant) throw NOT_FOUND();
    const { suspension } = tenant;
    const peopleIds = [tenant.review?.reviewedBy, suspension?.suspendedBy, suspension?.reactivatedBy].filter((id): id is Types.ObjectId => Boolean(id));
    const [admin, people, year] = await Promise.all([
      adminOf(tenant._id),
      User.find({ _id: { $in: peopleIds } }).select("name").lean(),
      AcademicYearService.onboardingYear(tenant._id),
    ]);
    const names = new Map(people.map((p) => [p._id.toString(), p.name]));
    const nameOf = (id?: Types.ObjectId) => (id ? names.get(id.toString()) ?? null : null);
    const [item] = await toListItems([tenant]);

    return {
      tenant: item,
      steps: buildSchoolSteps(tenant, admin, year),
      onboarding: toOnboardingProgress(tenant),
      admin: admin
        ? { name: admin.name, email: admin.email, emailVerifiedAt: admin.emailVerifiedAt?.toISOString() ?? null }
        : null,
      review: {
        reviewedAt: tenant.review?.reviewedAt?.toISOString() ?? null,
        reviewedByName: nameOf(tenant.review?.reviewedBy),
        approvedAt: tenant.review?.approvedAt?.toISOString() ?? null,
        rejectionReason: tenant.review?.rejectionReason || null,
        note: tenant.review?.note || null,
      },
      suspension: suspension?.suspendedAt
        ? {
            suspendedAt: suspension.suspendedAt.toISOString(),
            suspendedByName: nameOf(suspension.suspendedBy),
            reason: suspension.reason || null,
            reactivatedAt: suspension.reactivatedAt?.toISOString() ?? null,
            reactivatedByName: nameOf(suspension.reactivatedBy),
            note: suspension.note || null,
          }
        : null,
      whatsapp: await WhatsAppAccessService.get(tenantId),
    };
  }

  static async approve(tenantId: string, reviewerId: string, note?: string, freeMonths?: number): Promise<TenantListItem> {
    // Two schools that were both waiting may have saved the same number: the second one to be approved is stopped here.
    if (await Tenant.exists({ _id: tenantId, approvalStatus: "pending" })) await assertReadyToApprove(tenantId);
    const now = new Date();
    const tenant = await decide(tenantId, {
      approvalStatus: "approved",
      "review.reviewedAt": now,
      "review.reviewedBy": reviewerId,
      "review.approvedAt": now,
      "review.rejectionReason": "",
      "review.note": note ?? "",
    });
    // The academic year the school named at sign-up becomes its active year (sections made from now on belong to it). A
    // failure here must never undo the approval: the next read of the current year finishes the job (AcademicYearService.current).
    await AcademicYearService.activateOnboardingYear(tenant._id).catch((err) =>
      reportError(err, { step: "activate the academic year from the school profile", tenantId })
    );
    // Each medium starts with the classes, sections, seats and timing the school filled in. A failure here must never undo the approval:
    // a side that could not be made is made when the administrator next opens the app, and a page left empty offers the same setup by hand.
    await MediumService.setUp(tenantId).catch((err) => reportError(err, { step: "start the school from its sign-up form", tenantId }));
    // The free months start today. A failure here must never undo the approval: the first read of the subscription does the same.
    await SubscriptionService.start(tenantId, freeMonths).catch((err) => reportError(err, { step: "start the subscription", tenantId }));
    const admin = await adminOf(tenant._id);
    if (admin) notifySchoolApproved(tenant, { name: admin.name, email: admin.email });
    return (await toListItems([tenant]))[0];
  }

  static async reject(tenantId: string, reviewerId: string, reason: string): Promise<TenantListItem> {
    const tenant = await decide(tenantId, {
      approvalStatus: "rejected",
      "review.reviewedAt": new Date(),
      "review.reviewedBy": reviewerId,
      "review.approvedAt": null,
      "review.rejectionReason": reason,
      "review.note": "",
    });
    const admin = await adminOf(tenant._id);
    if (admin) notifySchoolRejected(tenant, { name: admin.name, email: admin.email }, reason);
    return (await toListItems([tenant]))[0];
  }

  /**
   * Switches an approved school off. Its people (admin, staff, teachers, parents, every medium and branch) are signed out at once: their
   * open screens and apps are told, their saved sign-ins are deleted, their phones stop ringing, and nobody can sign in until the school
   * is switched back on; then everyone signs in afresh.
   */
  static async suspend(tenantId: string, actorId: string, reason: string): Promise<TenantListItem> {
    const tenant = await switchActive(
      tenantId,
      true,
      { "suspension.suspendedAt": new Date(), "suspension.suspendedBy": actorId, "suspension.reason": reason },
      { "suspension.reactivatedAt": 1, "suspension.reactivatedBy": 1, "suspension.note": 1 }
    );
    const people = await User.find({ tenantId: { $in: await MediumService.familyIds(tenant._id) } }).select("_id").lean();
    const userIds = people.map((p) => p._id);
    await Promise.all([RefreshToken.deleteMany({ userId: { $in: userIds } }), DeviceToken.deleteMany({ userId: { $in: userIds } }).setOptions(ALL_TENANTS)]);
    // After the sign-ins are gone: an app that hears this cannot come back with the old one.
    for (const userId of userIds) signOutNow(userId.toString(), "suspended");
    const admin = await adminOf(tenant._id);
    if (admin) notifySchoolSuspended(tenant, { name: admin.name, email: admin.email }, reason);
    return (await toListItems([tenant]))[0];
  }

  static async reactivate(tenantId: string, actorId: string, note?: string): Promise<TenantListItem> {
    const tenant = await switchActive(tenantId, false, {
      "suspension.reactivatedAt": new Date(),
      "suspension.reactivatedBy": actorId,
      "suspension.note": note ?? "",
    });
    const admin = await adminOf(tenant._id);
    if (admin) notifySchoolReactivated(tenant, { name: admin.name, email: admin.email });
    return (await toListItems([tenant]))[0];
  }
}
