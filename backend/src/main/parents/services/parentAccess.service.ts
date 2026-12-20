import { Guardian, type IGuardian } from "../../students/models/Guardian";
import { primaryChildOf, Student } from "../../students/models/Student";
import { fullName } from "../../students/services/shared";
import { addressLine } from "../../tenants/services/medium.service";
import { Tenant } from "../../tenants/models/Tenant";
import { ALL_TENANTS } from "../../tenants/plugins/tenantScope";

/** One school a number may open, as the parent app lists it to choose from. */
export interface ParentSchoolDto {
  tenantId: string;
  name: string;
  /** The branch, for a school with more than one. */
  branch: string | null;
  /** "English Medium", for a school with more than one medium or branch. */
  medium: string | null;
  address: string;
  /** The parent's children who study there now. */
  children: string[];
}

export interface ParentPlace {
  guardian: IGuardian;
  school: ParentSchoolDto;
}

/**
 * Who may be signed in to the parent app (2026-12-01, the owner): a guardian (father, mother or other) of a school that is open, while they
 * are the primary contact (2026-12-20) of at least one active student there. The number a school registered is how they are found.
 */
export class ParentAccess {
  /** The schools this mobile number opens now, by name. Empty when there is none. */
  static async placesOf(mobile: string): Promise<ParentPlace[]> {
    // Across schools on purpose: the parent types a number and no school; each answer below is then read within its own school.
    const guardians = await Guardian.find({ mobile }).setOptions(ALL_TENANTS).lean();
    if (guardians.length === 0) return [];
    const open = await Tenant.find({ _id: { $in: guardians.map((g) => g.tenantId) }, isActive: true, approvalStatus: "approved" })
      .select("name medium branch address")
      .lean();
    const schools = new Map(open.map((t) => [t._id.toString(), t]));
    const places = await Promise.all(
      guardians.map(async (guardian): Promise<ParentPlace | null> => {
        const tenant = schools.get(guardian.tenantId.toString());
        if (!tenant) return null;
        const children = await Student.find({ tenantId: guardian.tenantId, status: "active", ...primaryChildOf(guardian._id) }).select("firstName lastName").lean();
        if (children.length === 0) return null;
        return {
          guardian,
          school: {
            tenantId: tenant._id.toString(),
            name: tenant.name,
            branch: tenant.branch?.name ?? null,
            medium: tenant.medium?.label ?? null,
            address: addressLine(tenant.address),
            children: children.map(fullName).sort((a, b) => a.localeCompare(b)),
          },
        };
      })
    );
    const label = (p: ParentPlace) => [p.school.name, p.school.branch, p.school.medium].join(" ");
    return places.filter((p) => p !== null).sort((a, b) => label(a).localeCompare(label(b)));
  }
}
