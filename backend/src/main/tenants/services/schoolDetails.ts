import type { IAcademicYear } from "../../academics/models/AcademicYear";
import { minutesToClock } from "../../timetable/time";
import type { IUser } from "../../users/models/User";
import type { IMediumPlan, IOtherBranch, IPlanSlot, ITenant } from "../models/Tenant";

/** A row of a day as the form shows it: times as "08:30". */
export interface PlanSlotDto {
  kind: IPlanSlot["kind"];
  label: string;
  start: string;
  end: string;
}

/** One medium's classes and timing, as the form fills from it. */
export interface MediumPlanDto {
  medium: string;
  lowestClass: string;
  highestClass: string;
  seniorStreams: string[];
  classes: { name: string; sections: number; seats: number }[];
  week: { days: number[]; usual: PlanSlotDto[]; saturday: PlanSlotDto[] | null };
}

const toSlotDtos = (slots: readonly IPlanSlot[]): PlanSlotDto[] => slots.map((s) => ({ kind: s.kind, label: s.label ?? "", start: minutesToClock(s.start), end: minutesToClock(s.end) }));

const toPlanDto = (plan: IMediumPlan): MediumPlanDto => ({
  medium: plan.medium,
  lowestClass: plan.lowestClass,
  highestClass: plan.highestClass,
  seniorStreams: [...(plan.seniorStreams ?? [])],
  classes: (plan.classes ?? []).map((c) => ({ name: c.name, sections: c.sections, seats: c.seats })),
  week: { days: [...(plan.week?.days ?? [])], usual: toSlotDtos(plan.week?.usual ?? []), saturday: plan.week?.saturday?.length ? toSlotDtos(plan.week.saturday) : null },
});

/** One board as the form fills from it. */
export interface BoardDto {
  board: string;
  /** Only for "State Board"; "" otherwise. */
  stateBoard: string;
  /** Only for "Other": what the school calls the board; "" otherwise. */
  otherBoard: string;
  /** This board's own affiliation / recognition number; "" when not given. */
  affiliationNumber: string;
  mediums: string[];
  /** Each medium's classes and timing; empty until the school has filled them in. */
  plans: MediumPlanDto[];
}

/** Where a branch other than the first is and how to reach it, named like step 1's boxes. */
export interface BranchDetailsDto {
  key: string;
  branchName: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  pincode: string;
  division: string;
  district: string;
  schoolPhone: string;
  schoolEmail: string;
  website: string;
  udiseCode: string;
  latitude?: string;
  longitude?: string;
}

type BoardEntry = NonNullable<NonNullable<ITenant["profile"]>["boardEntries"]>[number];

const toBoardDto = (entry: BoardEntry): BoardDto => ({
  board: entry.board,
  stateBoard: entry.stateBoard ?? "",
  otherBoard: entry.otherBoard ?? "",
  affiliationNumber: entry.affiliationNumber ?? "",
  mediums: [...entry.mediums],
  plans: (entry.plans ?? []).map(toPlanDto),
});

/** The map pin as the form's boxes hold it; nothing when no pin was set. */
const pinBoxes = (address: { latitude?: number | null; longitude?: number | null } | undefined) =>
  address?.latitude != null && address.longitude != null ? { latitude: String(address.latitude), longitude: String(address.longitude) } : {};

const toBranchDetails = (b: IOtherBranch): BranchDetailsDto => ({
  ...pinBoxes(b.address),
  key: b.key,
  branchName: b.name,
  addressLine1: b.address?.line1 ?? "",
  addressLine2: b.address?.line2 ?? "",
  city: b.address?.city ?? "",
  state: b.address?.state ?? "",
  pincode: b.address?.pincode ?? "",
  division: b.address?.division ?? "",
  district: b.address?.district ?? "",
  schoolPhone: b.contactPhone ?? "",
  schoolEmail: b.schoolEmail ?? "",
  website: b.website ?? "",
  udiseCode: b.udiseCode ?? "",
});

/**
 * The onboarding answers as the API shows them, read back from where they are really stored
 * (the school, and the administrator's own user record). Empty boxes are "" or null so a form can
 * be filled straight from this. Used by the onboarding screens and by the super admin's review page.
 */
export interface SchoolSteps {
  1: {
    schoolName: string;
    schoolType: string | null;
    /** Every board the school (its first branch) follows, each with its medium(s). Empty until the school adds one. */
    boards: BoardDto[];
    /** The boards of every other branch, in the order of `steps[2].branches`; a branch not filled in yet has none. */
    branchBoards: { key: string; branchName: string; boards: BoardDto[] }[];
    /** The first and the last class the school runs (across all its mediums). */
    lowestClass: string | null;
    highestClass: string | null;
    approxStudents: number | null;
    /** 1-12: the month of the academic year's start date (April for an older school that gave nothing). */
    sessionStartMonth: number;
    /**
     * The school's first academic year, as named in this form: calendar days "2026-04-01", "" until saved. `status` is
     * "pending" until the school is approved, then "active"; null while there is none.
     */
    academicYear: { name: string; startDate: string; endDate: string; status: string | null };
    udiseCode: string;
    establishedYear: number | null;
    /** Where the school's logo is, under the API's address; "" when it has none. */
    logoUrl: string;
  };
  2: {
    addressLine1: string;
    addressLine2: string;
    city: string;
    state: string;
    pincode: string;
    /** "" only for a school saved before the division had to be given. */
    division: string;
    district: string;
    /** The 10 digits after +91. */
    schoolPhone: string;
    /** The email the school signed up with; it cannot be changed. */
    schoolEmail: string;
    website: string;
    /** What the first branch is called; "" for a school with one branch. */
    branchName: string;
    /** The school's other branches; empty for a school with one. */
    branches: BranchDetailsDto[];
    /** The pin on the map; missing when none was set. */
    latitude?: string;
    longitude?: string;
  };
  3: {
    adminName: string;
    designation: string | null;
    /** What they wrote in when the role is "Other"; "" otherwise. */
    designationOther: string;
    mobile: string;
    alternateMobile: string;
  };
  4: { confirmed: boolean };
}

type AdminLike = Pick<IUser, "name" | "phone" | "alternatePhone" | "designation" | "designationOther">;

type YearLike = Pick<IAcademicYear, "name" | "startDate" | "endDate" | "status">;

const calendarDay = (date: Date) => date.toISOString().slice(0, 10);

/** The states in which the school can still fill in its sign-up form. */
const BEING_FILLED: readonly ITenant["approvalStatus"][] = ["invited", "onboarding", "rejected"];

export function buildSchoolSteps(tenant: ITenant, admin: AdminLike | null, year: YearLike | null = null): SchoolSteps {
  const profile = tenant.profile ?? {};
  const address = tenant.address ?? {};
  // The school's one email, for every branch: while the form is still being filled it is always the sign-up email (it cannot be changed);
  // afterwards, what was stored.
  const schoolEmail = BEING_FILLED.includes(tenant.approvalStatus) ? tenant.contactEmail : (tenant.schoolEmail ?? tenant.contactEmail);
  return {
    1: {
      schoolName: tenant.name,
      schoolType: profile.schoolType ?? null,
      boards: (profile.boardEntries ?? []).map(toBoardDto),
      branchBoards: (profile.otherBranches ?? []).map((b) => ({ key: b.key, branchName: b.name, boards: (b.boardEntries ?? []).map(toBoardDto) })),
      lowestClass: profile.lowestClass ?? null,
      highestClass: profile.highestClass ?? null,
      approxStudents: profile.approxStudents ?? null,
      sessionStartMonth: profile.sessionStartMonth ?? 4,
      academicYear: year
        ? { name: year.name, startDate: calendarDay(year.startDate), endDate: calendarDay(year.endDate), status: year.status }
        : { name: "", startDate: "", endDate: "", status: null },
      udiseCode: profile.udiseCode ?? "",
      establishedYear: profile.establishedYear ?? null,
      logoUrl: profile.logoUpdatedAt ? `/public/schools/${tenant._id.toString()}/logo?v=${new Date(profile.logoUpdatedAt).getTime()}` : "",
    },
    2: {
      ...pinBoxes(address),
      addressLine1: address.line1 ?? "",
      addressLine2: address.line2 ?? "",
      city: address.city ?? "",
      state: address.state ?? "",
      pincode: address.pincode ?? "",
      division: address.division ?? "",
      district: address.district ?? "",
      schoolPhone: tenant.contactPhone ?? "",
      schoolEmail,
      website: tenant.website ?? "",
      branchName: profile.branchName ?? "",
      branches: (profile.otherBranches ?? []).map((b) => ({ ...toBranchDetails(b), schoolEmail })),
    },
    3: {
      adminName: admin?.name ?? "",
      designation: admin?.designation ?? null,
      designationOther: admin?.designationOther ?? "",
      mobile: admin?.phone ?? "",
      alternateMobile: admin?.alternatePhone ?? "",
    },
    4: { confirmed: Boolean(tenant.onboarding?.declarationAcceptedAt) },
  };
}
