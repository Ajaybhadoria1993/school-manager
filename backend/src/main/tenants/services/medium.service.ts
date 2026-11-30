import { Types } from "mongoose";
import { reportError } from "../../../utils/logger";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { StructureService } from "../../academics/services/structure.service";
import { Teacher } from "../../staff/models/Teacher";
import { BellSchedule } from "../../timetable/models/BellSchedule";
import { ScheduleService } from "../../timetable/services/schedule.service";
import { MAIN_BRANCH, defaultBranchName } from "../constants";
import { Tenant, type IMediumPlan, type ITenant, type ITenantAddress } from "../models/Tenant";
import { sidesOfSchool } from "./schoolSides";
import { createMediumSide } from "./tenantFactory";

/** A branch, as the top bar shows it: its name, and its address when the pointer rests on it. */
export interface BranchDto {
  key: string;
  name: string;
  address: string;
}

/** A side of the school, as the top bar lists it: the medium, and (once the school has more than one branch) the branch it is in. */
export interface MediumDto {
  id: string;
  label: string;
  branch?: BranchDto;
}

/** "12 MG Road, Near City Mall, Indore, Indore, Madhya Pradesh 452001": the parts there are, once each. */
export function addressLine(address: ITenantAddress | undefined): string {
  if (!address) return "";
  const parts = [address.line1, address.line2, address.city, address.district !== address.city ? address.district : "", address.state].map((p) => p?.trim()).filter(Boolean);
  return [parts.join(", "), address.pincode?.trim()].filter(Boolean).join(" ");
}

type SideRecord = { _id: { toString(): string }; medium?: { label: string }; branch?: { key: string; name: string }; address?: ITenantAddress };

const toDto = (record: SideRecord): MediumDto => ({
  id: record._id.toString(),
  label: record.medium?.label ?? "",
  ...(record.branch ? { branch: { key: record.branch.key, name: record.branch.name, address: addressLine(record.address) } } : {}),
});

type BoardEntry = NonNullable<NonNullable<ITenant["profile"]>["boardEntries"]>[number];
type TenantLean = Pick<ITenant, "_id" | "name" | "nameKey" | "slug" | "subscriptionTier" | "source" | "contactEmail" | "schoolEmail" | "contactPhone" | "website" | "address" | "profile" | "review" | "isActive">;

interface Side {
  key: string;
  label: string;
  entry: BoardEntry;
  plan: IMediumPlan;
  /** Missing for a school with one branch. */
  branch?: { key: string; name: string };
  /** Where a branch other than the first is: its side takes this, not the school's own address. */
  place?: Pick<ITenant, "address" | "contactPhone" | "schoolEmail" | "website"> & { udiseCode?: string };
}

const boardNameOf = (entry: BoardEntry): string => entry.stateBoard || entry.otherBoard || entry.board;

/** The sides of one branch's boards. A school of one branch and one board says the medium alone; otherwise the board is named too. */
function sidesOfBoards(entries: readonly BoardEntry[], keyPrefix: string, severalBranches: boolean): Side[] {
  const oneBoard = entries.length === 1 && !severalBranches;
  return entries.flatMap((entry) =>
    (entry.plans ?? []).map((plan) => ({
      key: `${keyPrefix}${boardNameOf(entry).toLowerCase()}|${plan.medium.toLowerCase()}`,
      label: oneBoard ? `${plan.medium} Medium` : `${boardNameOf(entry)} · ${plan.medium} Medium`,
      entry,
      plan,
    }))
  );
}

/**
 * The sides a school said it has, in the order of its form: every medium of its first branch, then every medium of each other branch. A
 * first-branch side keeps the key it always had ("cbse|english"); another branch's starts with that branch's key ("b1a2:cbse|english").
 */
function sidesOf(tenant: Pick<ITenant, "profile">): Side[] {
  const others = tenant.profile?.otherBranches ?? [];
  const first = sidesOfBoards(tenant.profile?.boardEntries ?? [], "", others.length > 0);
  if (others.length === 0) return first;
  const main = { key: MAIN_BRANCH, name: tenant.profile?.branchName || defaultBranchName(0) };
  return [
    ...first.map((side) => ({ ...side, branch: main })),
    ...others.flatMap((b) =>
      sidesOfBoards(b.boardEntries ?? [], `${b.key}:`, true).map((side) => ({
        ...side,
        branch: { key: b.key, name: b.name },
        place: { address: b.address, contactPhone: b.contactPhone, schoolEmail: b.schoolEmail, website: b.website, udiseCode: b.udiseCode },
      }))
    ),
  ];
}

/**
 * The classes (with sections and seats) and the timing of one side. A side that already has a timing keeps it, so a repeated run never
 * undoes what the school has changed since.
 */
async function buildSide(tenantId: Types.ObjectId, plan: IMediumPlan): Promise<void> {
  const id = tenantId.toString();
  await StructureService.startFromPlan(id, plan);
  if (await BellSchedule.exists({ tenantId })) return;
  const saturday = plan.week.saturday?.length ? plan.week.saturday : null;
  await ScheduleService.replaceSchoolDay(id, { days: plan.week.days.map((day) => ({ day, slots: day === 6 && saturday ? saturday : plan.week.usual })) });
}

/**
 * A school can teach in more than one medium, each run on its own: its own classes, students, timing, teachers and year. The first medium
 * lives in the school's own record; every other one is a record that points to it (`parentTenantId`). Because each is simply a school to
 * the rest of the system, everything in it stays apart with no extra rule. People still see one school: the platform lists it once, it is
 * approved and suspended as one, and its administrator moves between the sides from the top bar (`X-School-Medium`, middleware/auth.ts).
 */
export class MediumService {
  /**
   * Builds what the school described, once it is approved. Nothing here may undo the approval: a side that fails is logged, and the
   * sides still missing are made the next time the administrator's session is read (`forSession`).
   */
  static async setUp(tenantId: string): Promise<void> {
    const parent = await Tenant.findById(tenantId).lean();
    if (!parent) return;
    const sides = sidesOf(parent);
    if (sides.length === 0) {
      // A school that signed up before each medium had its own plan: its classes come from its one range, as they always did.
      await StructureService.startFromProfile(parent);
      return;
    }
    if (sides.length > 1) await Tenant.updateOne({ _id: parent._id }, { $set: { medium: { key: sides[0].key, label: sides[0].label }, ...(sides[0].branch ? { branch: sides[0].branch } : {}) } });
    await buildSide(parent._id, sides[0].plan).catch((err) => reportError(err, { step: "build the first medium of a school", tenantId }));
    await MediumService.addMissingSides(tenantId, parent);
  }

  /**
   * An approved school that has just been given another branch: the first branch's records (the school's own and its other mediums) are
   * tagged as the first branch, the school's own record gets its side name if it had none (it had one medium), and the new branch's sides
   * are made.
   */
  static async branchAdded(tenantId: string): Promise<void> {
    const parent = await Tenant.findById(tenantId).lean();
    if (!parent) return;
    const sides = sidesOf(parent);
    const main = sides.find((side) => side.branch?.key === MAIN_BRANCH)?.branch;
    if (main) await Tenant.updateMany({ $or: [{ _id: parent._id }, { parentTenantId: parent._id }], branch: { $exists: false } }, { $set: { branch: main } });
    if (!parent.medium && sides[0]) await Tenant.updateOne({ _id: parent._id }, { $set: { medium: { key: sides[0].key, label: sides[0].label } } });
    await MediumService.addMissingSides(tenantId);
  }

  /** Makes the sides that do not exist yet (every side but the first). The ones that exist are not touched. */
  static async addMissingSides(tenantId: string, known?: TenantLean): Promise<void> {
    const parent = known ?? (await Tenant.findById(tenantId).lean());
    if (!parent) return;
    const others = sidesOf(parent).slice(1);
    if (others.length === 0) return;
    // A branch added after approval starts in the year the school is running now, not the one it signed up with.
    const running = await AcademicYear.findOne({ tenantId: parent._id, status: "active" }).lean();
    const year = running ?? (await AcademicYearService.onboardingYear(parent._id));
    for (const side of others) {
      try {
        if (await Tenant.exists({ parentTenantId: parent._id, "medium.key": side.key })) continue;
        const made = await createMediumSide(parent, { key: side.key, label: side.label }, { ...side.entry, mediums: [side.plan.medium], plans: [side.plan] }, side.plan, {
          branch: side.branch,
          place: side.place,
        });
        if (year) {
          await AcademicYearService.saveOnboardingYear(made._id, { name: year.name, startDate: year.startDate, endDate: year.endDate });
          await AcademicYearService.activateOnboardingYear(made._id);
        }
        await buildSide(made._id, side.plan);
      } catch (err) {
        reportError(err, { step: "build a medium of a school", tenantId, medium: side.key });
      }
    }
  }

  /**
   * The sides the school's administrator can move between, the school's own first. Empty for a school with one medium, so there is nothing
   * to switch. A side that the approval could not make is made here.
   */
  static async forSession(tenantId: string): Promise<MediumDto[]> {
    const parent = await Tenant.findById(tenantId).select("approvalStatus medium branch address profile.boardEntries profile.otherBranches profile.branchName").lean();
    if (!parent?.medium || parent.approvalStatus !== "approved") return [];
    const planned = sidesOf(parent).length;
    const fields = "medium branch address";
    let others = await Tenant.find({ parentTenantId: parent._id }).sort({ _id: 1 }).select(fields).lean();
    if (others.length < planned - 1) {
      await MediumService.addMissingSides(tenantId);
      others = await Tenant.find({ parentTenantId: parent._id }).sort({ _id: 1 }).select(fields).lean();
    }
    return [toDto(parent), ...others.map(toDto)];
  }

  /** The mediums a teacher teaches in, the one their login belongs to first. Empty unless there are at least two to move between. */
  static async forTeacher(tenantId: string, userId: string): Promise<MediumDto[]> {
    const sides = await sidesOfSchool(tenantId);
    if (sides.length < 2) return [];
    const teacher = new Types.ObjectId(userId);
    const taught = (await Promise.all(sides.map(async (side) => ((await Teacher.exists({ tenantId: side.id, userId: teacher, isActive: true })) ? side : null)))).filter((side) => side !== null);
    if (taught.length < 2) return [];
    const ownFirst = [...taught.filter((side) => side.id.toString() === tenantId), ...taught.filter((side) => side.id.toString() !== tenantId)];
    if (!ownFirst.some((side) => side.branch)) return ownFirst.map((side) => ({ id: side.id.toString(), label: side.mediumLabel }));
    const places = new Map((await Tenant.find({ _id: { $in: ownFirst.map((side) => side.id) } }).select("address").lean()).map((t) => [t._id.toString(), t.address]));
    return ownFirst.map((side) => toDto({ _id: side.id, medium: { label: side.mediumLabel }, branch: side.branch, address: places.get(side.id.toString()) }));
  }

  /** Every record of a school: its own and its sides'. */
  static async familyIds(tenantId: string | Types.ObjectId): Promise<Types.ObjectId[]> {
    const school = new Types.ObjectId(tenantId);
    const sides = await Tenant.find({ parentTenantId: school }).select("_id").lean();
    return [school, ...sides.map((s) => s._id)];
  }
}
