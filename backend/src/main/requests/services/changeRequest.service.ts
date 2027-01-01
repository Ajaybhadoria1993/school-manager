import { PermissionService } from "../../permissions/services/permission.service";
import { RolePermission } from "../../permissions/models/RolePermission";
import { StaffMember } from "../../staff/models/StaffMember";
import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { NotificationService } from "../../notifications/services/notification.service";
import { Tenant } from "../../tenants/models/Tenant";
import { User } from "../../users/models/User";
import { CHANGE_NEEDS_REQUEST, type ChangeKind, type RequestStatus } from "../constants";
import { ChangeRequest, type IChangeRequest, type INewMarks } from "../models/ChangeRequest";
import { RequestSetting } from "../models/RequestSetting";

export interface RequestCaller {
  userId: string;
  role: string;
}

/** Who changes a file, for its lock: the caller's school (where their requests are kept), their login and role. */
export interface Changer extends RequestCaller {
  tenantId: string;
}

/**
 * The one record a teacher's or a staff member's change requests are kept against, whichever page they come from: their teacher record (the
 * lowest id), else their staff record. Null for someone with neither.
 */
export function requestTargetOf(owners: readonly { ownerType: string; ownerId: { toString(): string } }[]): string | null {
  const pick = (type: string) => owners.filter((o) => o.ownerType === type).map((o) => o.ownerId.toString()).sort()[0];
  return pick("teacher") ?? pick("staff") ?? null;
}

/** The one thing a request is about (see constants CHANGE_KINDS). */
export interface ChangeTarget {
  kind: ChangeKind;
  targetId: string;
  part: string;
}

export interface ChangeRequestDto {
  id: string;
  kind: ChangeKind;
  targetId: string;
  part: string;
  title: string;
  detail: string | null;
  reason: string;
  /** A request for a child's marks: what they were and what is asked for ("40 / 50", "45 / 50"). Accepting it writes them. */
  newMarks?: { from: string; to: string };
  status: RequestStatus;
  requestedBy: { id: string; name: string; role: string };
  decidedBy: { id: string; name: string } | null;
  decidedAt: string | null;
  note: string | null;
  usedAt: string | null;
  createdAt: string;
}

const asId = (id: string) => new Types.ObjectId(id);

export const toRequestDto = (r: IChangeRequest): ChangeRequestDto => ({
  id: r._id.toString(),
  kind: r.kind,
  targetId: r.targetId.toString(),
  part: r.part,
  title: r.title,
  detail: r.detail ?? null,
  reason: r.reason,
  ...(r.newMarks ? { newMarks: { from: r.newMarks.from, to: r.newMarks.to } } : {}),
  status: r.status,
  requestedBy: { id: r.requestedBy.userId.toString(), name: r.requestedBy.name, role: r.requestedBy.role },
  decidedBy: r.decidedBy ? { id: r.decidedBy.userId.toString(), name: r.decidedBy.name } : null,
  decidedAt: r.decidedAt ? r.decidedAt.toISOString() : null,
  note: r.note ?? null,
  usedAt: r.usedAt ? r.usedAt.toISOString() : null,
  createdAt: r.createdAt.toISOString(),
});

/** The newest first; a page of the admin's list. */
const PAGE = 100;

/**
 * Change requests (docs/requests.md, 2026-12-08, the owner): what is given once (a document, CW/HW, a child's marks, an exam's syllabus) is not
 * changed or deleted again except by the school admin, or through a request the admin accepts, which allows that one change once. The admin
 * may let the principal answer requests too (Permissions page); who answers is never held to the lock.
 */
export class ChangeRequestService {
  /** The school's first side: a medium follows the school's setting. */
  private static async rootOf(tenantId: string): Promise<Types.ObjectId> {
    const tenant = await Tenant.findById(tenantId).select("parentTenantId").lean();
    return tenant?.parentTenantId ?? asId(tenantId);
  }

  static async settings(tenantId: string): Promise<{ principalMayDecide: boolean }> {
    const saved = await RequestSetting.findOne({ tenantId: await ChangeRequestService.rootOf(tenantId) }).select("principalMayDecide").lean();
    return { principalMayDecide: saved?.principalMayDecide ?? false };
  }

  static async saveSettings(tenantId: string, userId: string, principalMayDecide: boolean) {
    await RequestSetting.updateOne(
      { tenantId: await ChangeRequestService.rootOf(tenantId) },
      { $set: { principalMayDecide, updatedBy: asId(userId) } },
      { upsert: true }
    );
    return { principalMayDecide };
  }

  /** The school admin always; the principal when the admin allows it; anyone else when they were given *requests.decide* (2026-12-20). */
  static async mayDecide(tenantId: string | null, person: { userId: string; role: string }): Promise<boolean> {
    if (person.role === "school_admin") return true;
    if (!tenantId || person.role === "parent" || person.role === "student") return false;
    if (person.role === "principal") return (await ChangeRequestService.settings(tenantId)).principalMayDecide;
    return (await PermissionService.accessOf({ userId: person.userId, role: person.role, tenantId })).schoolPermissions.includes("requests.decide");
  }

  /**
   * Called by an upload, a delete or a marks save BEFORE it changes what was given (the caller checks first that something was given, and
   * that the new file is right). Whoever answers requests goes through; anyone else needs a request of theirs accepted for this one thing,
   * which this change uses up. `what`: the thing in words, for the error ("This document").
   */
  static async unlock(tenantId: string, caller: RequestCaller, target: ChangeTarget, what: string): Promise<void> {
    if (await ChangeRequestService.mayDecide(tenantId, caller)) return;
    const used = Types.ObjectId.isValid(target.targetId)
      ? await ChangeRequest.findOneAndUpdate(
          { tenantId: asId(tenantId), kind: target.kind, targetId: asId(target.targetId), part: target.part, status: "approved", "requestedBy.userId": asId(caller.userId) },
          { $set: { status: "used", usedAt: new Date() } },
          { sort: { createdAt: 1 } }
        ).lean()
      : null;
    if (!used) throw CHANGE_NEEDS_REQUEST(what);
  }

  /**
   * unlock for several things changed by one save (CW/HW photos taken off together): all of them must be allowed before any request is used,
   * so a save refused for one photo uses up nothing.
   */
  static async unlockAll(tenantId: string, caller: RequestCaller, targets: ChangeTarget[], what: string): Promise<void> {
    if (targets.length === 0 || (await ChangeRequestService.mayDecide(tenantId, caller))) return;
    const allowed = (t: ChangeTarget) => ({
      tenantId: asId(tenantId),
      kind: t.kind,
      targetId: asId(t.targetId),
      part: t.part,
      status: "approved" as const,
      "requestedBy.userId": asId(caller.userId),
    });
    for (const t of targets) if (!(await ChangeRequest.exists(allowed(t)))) throw CHANGE_NEEDS_REQUEST(what);
    for (const t of targets) await ChangeRequestService.unlock(tenantId, caller, t, what);
  }

  /** The ids of the people who answer requests: the school admins (of the school, for a medium too) and the principals when allowed. */
  private static async deciderIds(tenantId: string): Promise<string[]> {
    const school = asId(tenantId);
    const root = await ChangeRequestService.rootOf(tenantId);
    const principals = (await ChangeRequestService.settings(tenantId)).principalMayDecide;
    const roles = principals ? ["school_admin", "principal"] : ["school_admin"];
    const users = await User.find({ tenantId: { $in: [school, root] }, role: { $in: roles }, isActive: true }).select("_id").lean();
    return [...users.map((u) => u._id.toString()), ...(await ChangeRequestService.givenIds(tenantId))];
  }

  /** Those given *requests.decide* by the Permissions page or at Add staff: looked for only when the school gave it to anyone. */
  private static async givenIds(tenantId: string): Promise<string[]> {
    const school = asId(tenantId);
    const [list, person] = await Promise.all([
      RolePermission.exists({ tenantId: await ChangeRequestService.rootOf(tenantId), permissions: "requests.decide" }),
      StaffMember.exists({ tenantId: school, accessMode: "chosen", permissions: "requests.decide" }),
    ]);
    if (!list && !person) return [];
    const users = await User.find({ tenantId: school, role: { $nin: ["school_admin", "principal", "parent", "student"] }, isActive: true }).select("role").lean();
    const may = await Promise.all(users.map((u) => ChangeRequestService.mayDecide(tenantId, { userId: u._id.toString(), role: u.role })));
    return users.filter((_, i) => may[i]).map((u) => u._id.toString());
  }

  /** A new request: `about` is what the target is, in words, made by describe.ts (which also says the thing is there to change). */
  static async create(tenantId: string, caller: RequestCaller, target: ChangeTarget, reason: string, about: { title: string; detail: string | null; newMarks?: INewMarks }): Promise<ChangeRequestDto> {
    if (await ChangeRequestService.mayDecide(tenantId, caller)) {
      throw ApiError.conflict("You can change it yourself: no request is needed.", "NO_REQUEST_NEEDED");
    }
    const school = asId(tenantId);
    const same = { tenantId: school, kind: target.kind, targetId: asId(target.targetId), part: target.part, "requestedBy.userId": asId(caller.userId) };
    const open = await ChangeRequest.findOne({ ...same, status: { $in: ["pending", "approved"] } }).select("status").lean();
    if (open) {
      throw ApiError.conflict(
        open.status === "pending" ? "Your request for this is already with the school admin." : "Your request for this was accepted: you can change it now.",
        "REQUEST_ALREADY_OPEN"
      );
    }
    const user = await User.findById(caller.userId).select("name").lean();
    const made = await ChangeRequest.create({
      tenantId: school,
      kind: target.kind,
      targetId: asId(target.targetId),
      part: target.part,
      title: about.title,
      detail: about.detail,
      reason: reason.trim(),
      ...(about.newMarks ? { newMarks: about.newMarks } : {}),
      requestedBy: { userId: asId(caller.userId), name: user?.name ?? "Someone", role: caller.role },
    });
    const dto = toRequestDto(made.toObject());
    NotificationService.later(tenantId, caller.userId, async () => [
      { to: await ChangeRequestService.deciderIds(tenantId), kind: "request.sent", title: `${dto.requestedBy.name} asks to change: ${dto.title}`, body: dto.newMarks ? `${dto.newMarks.from} → ${dto.newMarks.to}. ${dto.reason}` : dto.reason, link: "/requests" },
    ]);
    return dto;
  }

  /** The admin's list: newest first; `pending` only, or every request. With how many wait for an answer. */
  static async list(tenantId: string, status: "pending" | "all"): Promise<{ items: ChangeRequestDto[]; pending: number }> {
    const school = asId(tenantId);
    const [rows, pending] = await Promise.all([
      ChangeRequest.find(status === "pending" ? { tenantId: school, status: "pending" } : { tenantId: school }).sort({ createdAt: -1, _id: -1 }).limit(PAGE).lean(),
      ChangeRequest.countDocuments({ tenantId: school, status: "pending" }),
    ]);
    return { items: rows.map(toRequestDto), pending };
  }

  /** The caller's own requests, newest first: the pages show each thing's state from them (asked, allowed, declined). */
  static async mine(tenantId: string, userId: string): Promise<{ items: ChangeRequestDto[] }> {
    const rows = await ChangeRequest.find({ tenantId: asId(tenantId), "requestedBy.userId": asId(userId) }).sort({ createdAt: -1, _id: -1 }).limit(200).lean();
    return { items: rows.map(toRequestDto) };
  }

  /**
   * Accepts (one change allowed) or declines a request that waits; the person who asked hears it. `pageOf` (describe.ts) says where they change it. One that
   * carries the new marks is done as it is accepted: `apply` (newMarks.ts) writes them and answers what they are now; when it cannot, the request waits on.
   */
  static async decide(
    tenantId: string,
    decider: RequestCaller,
    id: string,
    approve: boolean,
    note: string | null,
    how: {
      pageOf: (tenantId: string, about: { kind: ChangeKind; targetId: string; askedBy: string }) => Promise<string | null>;
      apply: (request: IChangeRequest, deciderName: string) => Promise<string>;
    }
  ): Promise<ChangeRequestDto> {
    if (!(await ChangeRequestService.mayDecide(tenantId, decider))) {
      throw ApiError.forbidden("Only the school admin answers requests", "FORBIDDEN");
    }
    const school = asId(tenantId);
    const found = Types.ObjectId.isValid(id) ? await ChangeRequest.findOne({ tenantId: school, _id: asId(id) }).select("newMarks").lean() : null;
    if (!found) throw ApiError.notFound("Request not found", "REQUEST_NOT_FOUND");
    const user = await User.findById(decider.userId).select("name").lean();
    const name = user?.name ?? "The school";
    const writes = approve && !!found.newMarks;
    const now = new Date();
    // Taken first, so two people answering at once cannot both be heard.
    let decided = await ChangeRequest.findOneAndUpdate(
      { tenantId: school, _id: found._id, status: "pending" },
      { $set: { status: writes ? "used" : approve ? "approved" : "declined", decidedBy: { userId: asId(decider.userId), name }, decidedAt: now, note: note?.trim() || null, ...(writes ? { usedAt: now } : {}) } },
      { new: true }
    ).lean();
    if (!decided) throw ApiError.conflict("This request was already answered.", "REQUEST_DECIDED");
    if (writes) {
      const mine = { tenantId: school, _id: found._id };
      try {
        const to = await how.apply(decided, name);
        if (to !== decided.newMarks!.to) decided = (await ChangeRequest.findOneAndUpdate(mine, { $set: { "newMarks.to": to } }, { new: true }).lean()) ?? decided;
      } catch (err) {
        await ChangeRequest.updateOne(mine, { $set: { status: "pending", decidedBy: null, decidedAt: null, note: null, usedAt: null } });
        throw err;
      }
    }
    const dto = toRequestDto(decided);
    NotificationService.later(tenantId, decider.userId, async () => [
      {
        to: [dto.requestedBy.id],
        kind: "request.decided",
        title: writes ? `Accepted: ${dto.title} now ${dto.newMarks!.to}` : approve ? `Accepted: you can change ${dto.title} once` : `Declined: ${dto.title}`,
        body: dto.note,
        // The record may be gone meanwhile: the answer is told all the same.
        link: await how.pageOf(tenantId, { kind: dto.kind, targetId: dto.targetId, askedBy: dto.requestedBy.id }).catch(() => null),
      },
    ]);
    return dto;
  }
}
