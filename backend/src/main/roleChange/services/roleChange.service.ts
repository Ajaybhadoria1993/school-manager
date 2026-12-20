import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { logger } from "../../../utils/logger";
import { notifySuperAdminsOfRoleChange } from "../../tenants/services/notifications";
import { isDuplicateKey } from "../../academics/services/shared";
import { NotificationService } from "../../notifications/services/notification.service";
import { Tenant } from "../../tenants/models/Tenant";
import { ALL_TENANTS } from "../../tenants/plugins/tenantScope";
import { User } from "../../users/models/User";
import { RoleChangeRequest, type IRoleChangeRequest, type RoleChangeStatus } from "../models/RoleChangeRequest";
import type { CreateRoleChangeInput } from "../schemas/roleChange.schemas";

export interface RoleChangeDto {
  id: string;
  from: string;
  to: string;
  reason: string;
  status: RoleChangeStatus;
  note: string | null;
  createdAt: string;
  decidedAt: string | null;
}
/** As the platform team sees it: with the school and who asked. */
export type PlatformRoleChangeDto = RoleChangeDto & { school: string; schoolId: string; admin: string; email: string | null };

const toDto = (r: IRoleChangeRequest): RoleChangeDto => ({
  id: r._id.toString(),
  from: r.from,
  to: r.to,
  reason: r.reason,
  status: r.status,
  note: r.note ?? null,
  createdAt: r.createdAt.toISOString(),
  decidedAt: r.decidedAt ? r.decidedAt.toISOString() : null,
});

const PENDING = () => ApiError.conflict("A request of yours is already waiting.", "REQUEST_PENDING");

/**
 * The main admin's own post changes only when the platform team approves it (2026-12-20). `tenantId` here is the admin's own school (where
 * their login belongs), whatever board or branch they have open.
 */
export class RoleChangeService {
  /** The post the admin has, and their latest request (one taken back is not shown). */
  static async mine(tenantId: string, userId: string): Promise<{ current: string | null; request: RoleChangeDto | null }> {
    const [user, latest] = await Promise.all([
      User.findById(userId).select("designation").lean(),
      RoleChangeRequest.findOne({ tenantId, userId, status: { $ne: "cancelled" } }).sort({ createdAt: -1, _id: -1 }).lean(),
    ]);
    return { current: user?.designation || null, request: latest ? toDto(latest) : null };
  }

  static async create(tenantId: string, userId: string, input: CreateRoleChangeInput): Promise<RoleChangeDto> {
    const user = await User.findById(userId).select("designation name email").lean();
    if ((user?.designation ?? "") === input.role) throw ApiError.badRequest(`You are already the ${input.role}.`, "ROLE_UNCHANGED", [{ path: "role", message: "Choose a different role" }]);
    if (await RoleChangeRequest.exists({ tenantId, userId, status: "pending" })) throw PENDING();
    try {
      const made = await RoleChangeRequest.create({ tenantId, userId, from: user?.designation ?? "", to: input.role, reason: input.reason });
      await RoleChangeService.tellPlatform(tenantId, { name: user?.name ?? "", email: user?.email ?? "" }, made);
      return toDto(made);
    } catch (err) {
      if (isDuplicateKey(err)) throw PENDING();
      throw err;
    }
  }

  /** The platform team hears of a new request by email. The request is made already: a failure here is only logged. */
  private static async tellPlatform(tenantId: string, admin: { name: string; email: string }, request: IRoleChangeRequest): Promise<void> {
    try {
      const school = await Tenant.findById(tenantId).select("name").lean();
      await notifySuperAdminsOfRoleChange({ schoolName: school?.name ?? "", adminName: admin.name, adminEmail: admin.email, from: request.from, to: request.to, reason: request.reason });
    } catch (err) {
      logger.error("Failed to tell the platform team of a role change request", err);
    }
  }

  static async cancel(tenantId: string, userId: string): Promise<void> {
    const done = await RoleChangeRequest.updateOne({ tenantId, userId, status: "pending" }, { $set: { status: "cancelled" } });
    if (done.modifiedCount === 0) throw ApiError.notFound("No request is waiting.", "REQUEST_NOT_FOUND");
  }

  /** Every school's requests, the newest first: for the platform team only. */
  static async listAll(status: "pending" | "all"): Promise<{ items: PlatformRoleChangeDto[] }> {
    const rows = await RoleChangeRequest.find(status === "pending" ? { status } : { status: { $ne: "cancelled" } })
      .sort({ createdAt: -1, _id: -1 })
      .limit(200)
      .setOptions(ALL_TENANTS)
      .lean();
    const [schools, users] = await Promise.all([
      Tenant.find({ _id: { $in: rows.map((r) => r.tenantId) } }).select("name").lean(),
      User.find({ _id: { $in: rows.map((r) => r.userId) } }).select("name email").lean(),
    ]);
    const schoolOf = new Map(schools.map((t) => [t._id.toString(), t.name]));
    const userOf = new Map(users.map((u) => [u._id.toString(), u]));
    return {
      items: rows.map((r) => ({
        ...toDto(r),
        school: schoolOf.get(r.tenantId.toString()) ?? "",
        schoolId: r.tenantId.toString(),
        admin: userOf.get(r.userId.toString())?.name ?? "",
        email: userOf.get(r.userId.toString())?.email ?? null,
      })),
    };
  }

  /** Approves or rejects a waiting request, once; the post changes on approval, and the admin is told either way. */
  static async decide(id: string, deciderId: string, approve: boolean, note: string | null): Promise<{ request: RoleChangeDto; tenantId: string }> {
    const found = await RoleChangeRequest.findOne({ _id: new Types.ObjectId(id) }).setOptions(ALL_TENANTS).lean();
    if (!found) throw ApiError.notFound("Request not found", "REQUEST_NOT_FOUND");
    const tenantId = found.tenantId.toString();
    const decided = await RoleChangeRequest.findOneAndUpdate(
      { _id: found._id, tenantId, status: "pending" },
      { $set: { status: approve ? "approved" : "rejected", note, decidedBy: new Types.ObjectId(deciderId), decidedAt: new Date() } },
      { new: true }
    ).lean();
    if (!decided) throw ApiError.conflict("This request is already answered.", "REQUEST_ANSWERED");
    if (approve) await User.updateOne({ _id: decided.userId }, { $set: { designation: decided.to, designationOther: "" } });
    NotificationService.later(tenantId, deciderId, async () => [
      {
        to: [decided.userId.toString()],
        kind: "request.decided",
        title: approve ? `Your role is now ${decided.to}` : "Your role change was not approved",
        body: note,
        link: "/settings",
      },
    ]);
    return { request: toDto(decided), tenantId };
  }
}
