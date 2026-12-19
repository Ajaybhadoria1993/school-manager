import { randomBytes } from "crypto";
import { ApiError } from "../../../utils/ApiError";
import type { IAcademicYear } from "../../academics/models/AcademicYear";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { logger } from "../../../utils/logger";
import { MAX_LOGO_SIDE, tooBigToDraw } from "../../../utils/pdf/logo";
import { MAIN_BRANCH, MAX_OTHER_BRANCHES, ONBOARDING_STEP_COUNT, DATA_STEPS, defaultBranchName } from "../../tenants/constants";
import { MediumService } from "../../tenants/services/medium.service";
import { SchoolLogo } from "../../tenants/models/SchoolLogo";
import { Tenant, type ApprovalStatus, type IOtherBranch, type ITenant } from "../../tenants/models/Tenant";
import { notifySuperAdminsOfSubmission } from "../../tenants/services/notifications";
import { buildSchoolSteps, type SchoolSteps } from "../../tenants/services/schoolDetails";
import { assertAdminMobileFree, assertSchoolPhoneFree } from "../../tenants/services/phoneRules";
import { nameKeyOf, SCHOOL_EXISTS } from "../../tenants/services/tenantFactory";
import {
  toOnboardingProgress,
  type OnboardingProgress,
} from "../../tenants/services/tenantState";
import { User, type IUser } from "../../users/models/User";
import { deleteFileRecords, putRecordFile } from "../../storage/storedFiles";
import {
  step1Schema,
  step2Schema,
  step3Schema,
  step4Schema,
  type AddBranchInput,
  type BranchPlaceInput,
  type ProfileInput,
  type Step1Input,
  type Step2Input,
} from "../schemas/onboarding.schemas";

/** While a school is in one of these states its administrator may still edit the form. */
const EDITABLE: ApprovalStatus[] = ["onboarding", "rejected"];

export interface OnboardingState {
  approvalStatus: ApprovalStatus;
  onboarding: OnboardingProgress;
  /** Only while rejected. */
  rejectionReason: string | null;
  steps: SchoolSteps;
}

interface Caller {
  userId: string;
  tenantId: string;
}

/** What a picture really is, from its first bytes (its name and its stated type can say anything). SVG is not offered: it can carry a script. */
export function pictureType(file: Buffer): string | null {
  if (file.length >= 8 && file.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (file.length >= 3 && file[0] === 0xff && file[1] === 0xd8 && file[2] === 0xff) return "image/jpeg";
  if (file.length >= 12 && file.toString("latin1", 0, 4) === "RIFF" && file.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

const LOCKED = () =>
  ApiError.forbidden("This application is with the platform team and cannot be edited right now.", "ONBOARDING_LOCKED");

async function load(caller: Caller): Promise<{ tenant: ITenant; admin: IUser & { email: string }; year: IAcademicYear | null }> {
  const [tenant, admin, year] = await Promise.all([
    Tenant.findById(caller.tenantId),
    User.findById(caller.userId),
    AcademicYearService.onboardingYear(caller.tenantId),
  ]);
  // The administrator signed up with an email (the invitation or the sign-up link): one without it is not one.
  if (!tenant || !admin?.email) throw ApiError.notFound("School not found", "NOT_FOUND");
  return { tenant, admin: admin as IUser & { email: string }, year };
}

function toState(tenant: ITenant, admin: IUser, year: IAcademicYear | null): OnboardingState {
  return {
    approvalStatus: tenant.approvalStatus,
    onboarding: toOnboardingProgress(tenant),
    rejectionReason: tenant.approvalStatus === "rejected" ? (tenant.review?.rejectionReason ?? null) : null,
    steps: buildSchoolSteps(tenant, admin, year),
  };
}

/**
 * Which of steps 1-4 are not valid yet, judged from what is actually stored (not from what the browser says). The stored answers are read
 * by topic (the school, its address, the year and boards): step 1 is the school and its address, step 2 the year and boards.
 */
function missingSteps(tenant: ITenant, admin: IUser, year: IAcademicYear | null): number[] {
  const steps = buildSchoolSteps(tenant, admin, year);
  const missing: number[] = [];
  if (!step1Schema.safeParse({ ...steps[1], ...steps[2] }).success) missing.push(1);
  if (!step2Schema.safeParse(steps[1]).success) missing.push(2);
  if (!step3Schema.safeParse(steps[3]).success) missing.push(3);
  if (!step4Schema.safeParse(steps[4]).success) missing.push(4);
  return missing;
}

/** A key for a branch the form has just added: "b" and 10 letters or digits. */
const newBranchKey = () => `b${randomBytes(8).toString("hex").slice(0, 10)}`;

const BRANCHES_CHANGED = () =>
  ApiError.conflict("Your branches were changed on the School Details screen. Open this screen again.", "BRANCHES_CHANGED", [
    { path: "branchBoards", message: "Your branches were changed on the School Details screen. Open this screen again." },
  ]);

/** A stored branch as plain data (a document's sub-record carries Mongoose's own fields). */
const plainBranch = (b: IOtherBranch): IOtherBranch => {
  const doc = b as IOtherBranch & { toObject?: () => IOtherBranch };
  return typeof doc.toObject === "function" ? doc.toObject() : b;
};

/** The map pin, when both halves of it were given. */
const pinOf = (b: { latitude?: number; longitude?: number }) => (b.latitude !== undefined && b.longitude !== undefined ? { latitude: b.latitude, longitude: b.longitude } : {});
/** The same, for saving field by field: a form sent without a pin takes the old one away. */
const pinSet = (b: { latitude?: number; longitude?: number }) => {
  const pin = pinOf(b);
  return { "address.latitude": pin.latitude ?? null, "address.longitude": pin.longitude ?? null };
};

/**
 * The other branches as step 1 describes them, each keeping the boards it already had (a branch is known by its key, so renaming or
 * reordering loses nothing). A branch the form has just added gets its key here. Every branch has the school's own email.
 */
function otherBranchesFrom(input: Step1Input["branches"], saved: readonly IOtherBranch[], schoolEmail: string): IOtherBranch[] {
  const byKey = new Map(saved.map((b) => [b.key, plainBranch(b)]));
  return input.map((b) => {
    const known = b.key ? byKey.get(b.key) : undefined;
    return {
      key: known ? known.key : newBranchKey(),
      name: b.branchName,
      address: { line1: b.addressLine1, line2: b.addressLine2 ?? "", city: b.city, state: b.state, division: b.division ?? "", district: b.district, pincode: b.pincode, ...pinOf(b) },
      contactPhone: b.schoolPhone,
      schoolEmail,
      website: b.website ?? "",
      udiseCode: b.udiseCode ?? "",
      boardEntries: known?.boardEntries ?? [],
    };
  });
}

/** Where a branch of an approved school is and how to reach it, from its boxes. Its email is the school's own, whatever was sent. */
const placeOf = (b: BranchPlaceInput, school: Pick<ITenant, "schoolEmail" | "contactEmail">) => ({
  address: { line1: b.addressLine1, line2: b.addressLine2 ?? "", city: b.city, state: b.state, division: b.division, district: b.district, pincode: b.pincode, ...pinOf(b) },
  contactPhone: b.schoolPhone,
  schoolEmail: school.schoolEmail ?? school.contactEmail,
  website: b.website ?? "",
  udiseCode: b.udiseCode ?? "",
});

/** Two branches with one name could not be told apart in the top bar. `box` is where the message goes. */
function assertFreeBranchName(names: (string | undefined)[], name: string, box: string): void {
  if (!names.some((n) => n?.trim().toLowerCase() === name.trim().toLowerCase())) return;
  throw ApiError.conflict("Another branch has this name.", "BRANCH_NAME_TAKEN", [{ path: box, message: "Another branch has this name." }]);
}

/** An approved school's own record (not a side of it), or why it cannot be changed. */
function approvedSchool(tenant: ITenant): void {
  if (tenant.approvalStatus !== "approved") throw LOCKED();
  if (tenant.parentTenantId) throw ApiError.forbidden("Switch to the main school to edit its profile.", "FORBIDDEN");
}

const mayChangeLogo = (tenant: ITenant) => EDITABLE.includes(tenant.approvalStatus) || tenant.approvalStatus === "approved";
/** The school's own record and the records of its other mediums, which show the same logo. */
const wholeSchool = (id: ITenant["_id"]) => ({ $or: [{ _id: id }, { parentTenantId: id }] });

export class OnboardingService {
  static async getState(caller: Caller): Promise<OnboardingState> {
    const { tenant, admin, year } = await load(caller);
    return toState(tenant, admin, year);
  }

  static async saveStep(caller: Caller, step: number, body: unknown): Promise<OnboardingState> {
    const { tenant, admin, year } = await load(caller);
    if (!EDITABLE.includes(tenant.approvalStatus)) throw LOCKED();

    const set: Record<string, unknown> = {};
    // The academic year is its own record (see AcademicYear); it is written right after the school update succeeded.
    let yearInput: Step2Input["academicYear"] | null = null;
    // The administrator's own details live on their user record; written only after the school update succeeded.
    let adminUpdate: Record<string, unknown> | null = null;
    // A branch added in step 1 has no boards yet, so step 2 is not done any more.
    let reopensStep2 = false;
    const savedBranches = tenant.profile?.otherBranches ?? [];

    if (step === 1) {
      const d = step1Schema.parse(body);
      // A number the school already saved is not asked again, only a new or changed one.
      await assertSchoolPhoneFree(tenant._id, d.schoolPhone, "schoolPhone", tenant.contactPhone);
      for (const [i, b] of d.branches.entries()) {
        await assertSchoolPhoneFree(tenant._id, b.schoolPhone, `branches.${i}.schoolPhone`, savedBranches.find((x) => x.key === b.key)?.contactPhone);
      }
      set["name"] = d.schoolName;
      set["nameKey"] = nameKeyOf(d.schoolName);
      set["profile.schoolType"] = d.schoolType;
      set["profile.approxStudents"] = d.approxStudents;
      set["profile.udiseCode"] = d.udiseCode ?? "";
      set["profile.establishedYear"] = d.establishedYear ?? null;
      set["address.line1"] = d.addressLine1;
      set["address.line2"] = d.addressLine2 ?? "";
      set["address.city"] = d.city;
      set["address.state"] = d.state;
      set["address.division"] = d.division ?? "";
      set["address.district"] = d.district;
      set["address.pincode"] = d.pincode;
      Object.assign(set, pinSet(d));
      set["contactPhone"] = d.schoolPhone;
      // The school's email is the one the sign-up link went to (and the administrator signs in with): it is not changed from the form.
      set["schoolEmail"] = tenant.contactEmail;
      set["website"] = d.website ?? "";
      const branches = otherBranchesFrom(d.branches, savedBranches, tenant.contactEmail);
      set["profile.branchName"] = d.branchName ?? "";
      set["profile.otherBranches"] = branches;
      reopensStep2 = branches.some((b) => b.boardEntries.length === 0);
    } else if (step === 2) {
      const d = step2Schema.parse(body);
      // One answer for every branch step 1 saved, and none for a branch it does not know.
      const given = new Map(d.branchBoards.map((b) => [b.key, b.boards]));
      const sameBranches = given.size === d.branchBoards.length && given.size === savedBranches.length && savedBranches.every((b) => given.has(b.key));
      if (!sameBranches) throw BRANCHES_CHANGED();
      set["profile.boardEntries"] = d.boards;
      set["profile.otherBranches"] = savedBranches.map((b) => ({ ...plainBranch(b), boardEntries: given.get(b.key) }));
      set["profile.lowestClass"] = d.lowestClass;
      set["profile.highestClass"] = d.highestClass;
      set["profile.sessionStartMonth"] = d.sessionStartMonth;
      yearInput = d.academicYear;
    } else if (step === 3) {
      const d = step3Schema.parse(body);
      await assertAdminMobileFree(tenant._id, admin._id, d.mobile, "mobile", admin.phone);
      adminUpdate = {
        name: d.adminName,
        designation: d.designation,
        designationOther: d.designationOther ?? "",
        phone: d.mobile,
        alternatePhone: d.alternateMobile ?? "",
      };
    } else if (step === 4) {
      step4Schema.parse(body);
      const missing = missingSteps(tenant, admin, year).filter((s) => s !== 4);
      if (missing.length > 0) {
        throw ApiError.badRequest("Finish the earlier steps first.", "ONBOARDING_INCOMPLETE", { missingSteps: missing });
      }
      set["onboarding.declarationAcceptedAt"] = new Date();
    } else {
      throw ApiError.badRequest("Unknown step", "VALIDATION_ERROR");
    }

    let updated: ITenant | null;
    try {
      // The status check inside the filter closes the gap where the school was submitted
      // (or decided on) between the check above and this write.
      updated = await Tenant.findOneAndUpdate(
        { _id: tenant._id, approvalStatus: { $in: EDITABLE } },
        { $set: set, $addToSet: { "onboarding.completedSteps": step } },
        { new: true }
      );
    } catch (err) {
      if ((err as { code?: number }).code === 11000) {
        const message = "A school with this name is already registered. Add the city or branch to the name.";
        throw ApiError.conflict(message, "SCHOOL_EXISTS", [{ path: "schoolName", message }]);
      }
      throw err;
    }
    if (!updated) throw LOCKED();
    if (adminUpdate) await User.updateOne({ _id: admin._id }, { $set: adminUpdate });
    let savedYear = year;
    if (yearInput) {
      try {
        savedYear = await AcademicYearService.saveOnboardingYear(tenant._id, yearInput);
      } catch (err) {
        // Without its academic year step 1 is not done: take it off the list again so the progress never claims otherwise.
        // (The school and its year are two records and this database has no multi-record transactions, so this undoes by hand.)
        await Tenant.updateOne({ _id: tenant._id }, { $pull: { "onboarding.completedSteps": 1 } }).catch(() => undefined);
        throw err;
      }
    }

    // Progress is derived from the steps that are done, never trusted from the browser.
    const done = new Set(updated.onboarding.completedSteps);
    if (reopensStep2 && done.has(2)) {
      done.delete(2);
      await Tenant.updateOne({ _id: tenant._id }, { $pull: { "onboarding.completedSteps": 2 } });
    }
    // Changing any answer voids the declaration: the school confirms again on the review step.
    // (A separate update: $pull and $addToSet cannot touch the same field in one write.)
    const voidsDeclaration = step !== 4;
    if (voidsDeclaration) done.delete(4);
    const next = Array.from({ length: ONBOARDING_STEP_COUNT }, (_, i) => i + 1).find((s) => !done.has(s));
    const allDone = DATA_STEPS.every((s) => done.has(s)) && done.has(4);
    const fresh = await Tenant.findOneAndUpdate(
      { _id: tenant._id, approvalStatus: { $in: EDITABLE } },
      {
        $set: {
          "onboarding.status": allDone ? "COMPLETED" : "IN_PROGRESS",
          "onboarding.currentStep": next ?? ONBOARDING_STEP_COUNT,
        },
        ...(voidsDeclaration
          ? { $pull: { "onboarding.completedSteps": 4 }, $unset: { "onboarding.declarationAcceptedAt": "" } }
          : {}),
      },
      { new: true }
    );

    const freshAdmin = await User.findById(admin._id);
    return toState(fresh ?? updated, freshAdmin ?? admin, savedYear);
  }

  /** Updates the approved school's public/contact details without changing onboarding or academic setup. */
  static async updateSchoolProfile(caller: Caller, input: ProfileInput): Promise<OnboardingState> {
    const { tenant } = await load(caller);
    // The signed-in account always starts on the main school; the guard stays in case a side is ever passed here.
    approvedSchool(tenant);
    const others = tenant.profile?.otherBranches ?? [];
    // The first branch's name only means something once there is another branch; left empty it is "Branch 1".
    const firstName = others.length > 0 ? (input.branchName ?? defaultBranchName(0)) : null;
    const renamesFirst = firstName !== null && firstName !== tenant.profile?.branchName;
    if (renamesFirst) assertFreeBranchName(others.map((b) => b.name), firstName, "branchName");

    await assertSchoolPhoneFree(tenant._id, input.schoolPhone, "schoolPhone", tenant.contactPhone);
    const set: Record<string, unknown> = {
      name: input.schoolName,
      nameKey: nameKeyOf(input.schoolName),
      "profile.schoolType": input.schoolType,
      "profile.approxStudents": input.approxStudents,
      "profile.udiseCode": input.udiseCode ?? "",
      "profile.establishedYear": input.establishedYear ?? null,
      "address.line1": input.addressLine1,
      "address.line2": input.addressLine2 ?? "",
      "address.city": input.city,
      "address.state": input.state,
      "address.division": input.division ?? "",
      "address.district": input.district,
      "address.pincode": input.pincode,
      ...pinSet(input),
      contactPhone: input.schoolPhone,
      // No `schoolEmail` here: the school's email cannot be changed.
      website: input.website ?? "",
      ...(renamesFirst ? { "profile.branchName": firstName, "branch.name": firstName } : {}),
    };

    let updated: ITenant | null;
    try {
      updated = await Tenant.findOneAndUpdate(
        { _id: tenant._id, approvalStatus: "approved", parentTenantId: null },
        { $set: set },
        { new: true, runValidators: true },
      );
    } catch (err) {
      if ((err as { code?: number }).code === 11000) throw SCHOOL_EXISTS();
      throw err;
    }
    if (!updated) throw LOCKED();

    // The name, type and size describe the whole school: every side follows. The address, contact and UDISE+ code are the first
    // branch's: only its own other mediums follow, never a side of another branch (it has its own address).
    const shared = { name: set.name, "profile.schoolType": set["profile.schoolType"], "profile.approxStudents": set["profile.approxStudents"], "profile.establishedYear": set["profile.establishedYear"] };
    const firstBranch = { ...set };
    delete firstBranch.nameKey;
    delete firstBranch["profile.branchName"];
    await Tenant.updateMany({ parentTenantId: updated._id, approvalStatus: "approved" }, { $set: shared }, { runValidators: true });
    await Tenant.updateMany(
      { parentTenantId: updated._id, approvalStatus: "approved", $or: [{ branch: { $exists: false } }, { "branch.key": MAIN_BRANCH }] },
      { $set: firstBranch },
      { runValidators: true },
    );

    return OnboardingService.getState(caller);
  }

  /**
   * Changes the name, address, contact and UDISE+ code of a branch other than the first, after approval: on the school's list of branches
   * and on every side (medium) of that branch. Its classes, students and everything else stay as they are.
   */
  static async updateBranch(caller: Caller, key: string, input: BranchPlaceInput): Promise<OnboardingState> {
    const { tenant } = await load(caller);
    approvedSchool(tenant);
    const others = tenant.profile?.otherBranches ?? [];
    const position = others.findIndex((b) => b.key === key);
    if (position < 0) throw ApiError.notFound("This branch is not part of your school.", "BRANCH_NOT_FOUND");
    const name = input.branchName ?? defaultBranchName(position + 1);
    assertFreeBranchName([tenant.profile?.branchName, ...others.filter((b) => b.key !== key).map((b) => b.name)], name, "branchName");
    await assertSchoolPhoneFree(tenant._id, input.schoolPhone, "schoolPhone", others[position].contactPhone);
    const place = placeOf(input, tenant);
    const saved = await Tenant.updateOne(
      { _id: tenant._id, approvalStatus: "approved", "profile.otherBranches.key": key },
      {
        $set: {
          "profile.otherBranches.$.name": name,
          "profile.otherBranches.$.address": place.address,
          "profile.otherBranches.$.contactPhone": place.contactPhone,
          "profile.otherBranches.$.schoolEmail": place.schoolEmail,
          "profile.otherBranches.$.website": place.website,
          "profile.otherBranches.$.udiseCode": place.udiseCode,
        },
      },
      { runValidators: true }
    );
    if (saved.matchedCount === 0) throw ApiError.notFound("This branch is not part of your school.", "BRANCH_NOT_FOUND");
    await Tenant.updateMany(
      { parentTenantId: tenant._id, "branch.key": key },
      { $set: { "branch.name": name, address: place.address, contactPhone: place.contactPhone, schoolEmail: place.schoolEmail, website: place.website, "profile.udiseCode": place.udiseCode } },
      { runValidators: true }
    );
    return OnboardingService.getState(caller);
  }

  /**
   * Adds a branch to an approved school: its place and its boards, and at once a side for each of its mediums, with its classes, sections,
   * seats and timing, in the year the school is running. The first time, the branch the school already has is given its name. Answers
   * with the new branch's first side, so the top bar can open it.
   */
  static async addBranch(caller: Caller, input: AddBranchInput): Promise<OnboardingState & { sideId: string | null }> {
    const { tenant } = await load(caller);
    approvedSchool(tenant);
    const others = tenant.profile?.otherBranches ?? [];
    const limit = () => ApiError.conflict(`A school can have at most ${MAX_OTHER_BRANCHES + 1} branches.`, "LIMIT_REACHED");
    if (others.length >= MAX_OTHER_BRANCHES) throw limit();
    const firstName = tenant.profile?.branchName || input.mainBranchName || defaultBranchName(0);
    const name = input.branch.branchName ?? defaultBranchName(others.length + 1);
    assertFreeBranchName([firstName, ...others.map((b) => b.name)], name, "branch.branchName");

    const key = newBranchKey();
    await assertSchoolPhoneFree(tenant._id, input.branch.schoolPhone, "branch.schoolPhone");
    const branch: IOtherBranch = { key, name, ...placeOf(input.branch, tenant), boardEntries: input.boards as IOtherBranch["boardEntries"] };
    // The limit is checked again by the write itself, so two adds at the same moment cannot pass it.
    const added = await Tenant.updateOne(
      { _id: tenant._id, approvalStatus: "approved", [`profile.otherBranches.${MAX_OTHER_BRANCHES - 1}`]: { $exists: false } },
      { $push: { "profile.otherBranches": branch }, $set: { "profile.branchName": firstName } },
      { runValidators: true }
    );
    if (added.matchedCount === 0) throw limit();
    await MediumService.branchAdded(tenant._id.toString());
    const side = await Tenant.findOne({ parentTenantId: tenant._id, "branch.key": key }).sort({ _id: 1 }).select("_id").lean();
    return { ...(await OnboardingService.getState(caller)), sideId: side?._id.toString() ?? null };
  }

  /**
   * The school's logo: while the form can still be edited, and afterwards from Settings (not while the platform team is looking at the
   * application). Replaces the one before, for every medium of the school. It does not count as a step of the form.
   */
  static async saveLogo(caller: Caller, file: Buffer | undefined): Promise<OnboardingState> {
    const { tenant } = await load(caller);
    if (!mayChangeLogo(tenant)) throw LOCKED();
    if (!file || file.length === 0) throw ApiError.badRequest("Choose a picture for the logo.", "LOGO_MISSING", [{ path: "logo", message: "Choose a picture for the logo." }]);
    const contentType = pictureType(file);
    if (!contentType) throw ApiError.badRequest("The logo must be a PNG, JPG or WebP picture.", "LOGO_NOT_IMAGE", [{ path: "logo", message: "The logo must be a PNG, JPG or WebP picture." }]);
    const tooBig = `The logo is too big in pixels. Use a picture up to ${MAX_LOGO_SIDE} x ${MAX_LOGO_SIDE}.`;
    if (tooBigToDraw(file)) throw ApiError.badRequest(tooBig, "LOGO_TOO_BIG", [{ path: "logo", message: tooBig }]);
    await putRecordFile(SchoolLogo, { tenantId: tenant._id }, "school-logo", tenant._id, { data: file, contentType });
    await Tenant.updateMany(wholeSchool(tenant._id), { $set: { "profile.logoUpdatedAt": new Date() } });
    return OnboardingService.getState(caller);
  }

  static async removeLogo(caller: Caller): Promise<OnboardingState> {
    const { tenant } = await load(caller);
    if (!mayChangeLogo(tenant)) throw LOCKED();
    await deleteFileRecords(SchoolLogo, { tenantId: tenant._id });
    await Tenant.updateMany(wholeSchool(tenant._id), { $unset: { "profile.logoUpdatedAt": "" } });
    return OnboardingService.getState(caller);
  }

  /** Sends the finished form to the platform team for a decision. */
  static async submit(caller: Caller): Promise<OnboardingState> {
    const { tenant, admin, year } = await load(caller);
    if (!EDITABLE.includes(tenant.approvalStatus)) {
      throw ApiError.conflict("This school was already submitted.", "INVALID_STATE");
    }

    const missing = missingSteps(tenant, admin, year);
    if (missing.length > 0) {
      throw ApiError.badRequest("Some steps are not finished yet.", "ONBOARDING_INCOMPLETE", { missingSteps: missing });
    }

    const wasRejected = tenant.approvalStatus === "rejected";
    const submitted = await Tenant.findOneAndUpdate(
      { _id: tenant._id, approvalStatus: { $in: EDITABLE } },
      {
        $set: { approvalStatus: "pending", "onboarding.submittedAt": new Date(), "onboarding.status": "COMPLETED" },
        ...(wasRejected ? { $inc: { "onboarding.resubmittedCount": 1 } } : {}),
      },
      { new: true }
    );
    if (!submitted) throw ApiError.conflict("This school was already submitted.", "INVALID_STATE");

    notifySuperAdminsOfSubmission(submitted, { name: admin.name, email: admin.email }, wasRejected).catch((err) =>
      logger.error("Failed to notify super admins about a submission", err)
    );

    return toState(submitted, admin, year);
  }
}
