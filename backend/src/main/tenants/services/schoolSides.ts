import { Types } from "mongoose";
import { Tenant } from "../models/Tenant";

export interface SchoolSide {
  id: Types.ObjectId;
  /** What a message names the side by: the medium, and its branch first once the school has more than one ("Palasia · English Medium"). */
  label: string;
  /** The medium alone ("English Medium"). */
  mediumLabel: string;
  /** The branch it belongs to; missing for a school with one branch. */
  branch?: { key: string; name: string };
}

type SideRecord = { _id: Types.ObjectId; medium?: { label: string }; branch?: { key: string; name: string } };

const toSide = (record: SideRecord): SchoolSide => {
  const mediumLabel = record.medium?.label ?? "";
  return { id: record._id, label: record.branch ? `${record.branch.name} · ${mediumLabel}` : mediumLabel, mediumLabel, ...(record.branch ? { branch: record.branch } : {}) };
};

/**
 * The sides (every medium of every branch) of the school this record belongs to, whichever of them it is: the school's own record first, then the others in the order
 * they were made. Empty for a school with one medium. Imports nothing but the model, so any service can use it.
 */
export async function sidesOfSchool(tenantId: string | Types.ObjectId): Promise<SchoolSide[]> {
  const id = new Types.ObjectId(tenantId);
  const record = await Tenant.findById(id).select("parentTenantId medium branch").lean();
  if (!record) return [];
  const root = record.parentTenantId ? await Tenant.findById(record.parentTenantId).select("medium branch").lean() : record;
  if (!root?.medium) return [];
  const others = await Tenant.find({ parentTenantId: root._id }).sort({ _id: 1 }).select("medium branch").lean();
  return [toSide(root), ...others.map(toSide)];
}

/** Every record of the school: all its mediums, or just this one. */
export async function recordsOfSchool(tenantId: string | Types.ObjectId): Promise<Types.ObjectId[]> {
  const sides = await sidesOfSchool(tenantId);
  return sides.length > 0 ? sides.map((s) => s.id) : [new Types.ObjectId(tenantId)];
}
