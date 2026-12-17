import type { DaySetup } from "../utils/timings";
import type { Slot } from "./timetable";
import type { ApprovalStatus } from "./tenant";

/** The academic year in the sign-up form. `status` is "pending" until the school is approved, then "active"; null before it is saved. */
export interface AcademicYearDraft {
  name: string;
  startDate: string;
  endDate: string;
  status: string | null;
}

export type OnboardingStatus = "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED";

export interface OnboardingProgress {
  status: OnboardingStatus;
  /** The next step to do, 1-based. */
  currentStep: number;
  completedSteps: number[];
  submittedAt: string | null;
  resubmittedCount: number;
}

/** One board the school follows, with the medium(s) it is taught in (CBSE in English, the M.P. Board in Hindi and English...). */
export type BoardEntry = {
  board: string;
  /** Only for "State Board"; "" otherwise. */
  stateBoard: string;
  /** Only for "Other": what the school calls the board; "" otherwise. */
  otherBoard: string;
  /** This board's own affiliation / recognition number; "" when not given. */
  affiliationNumber: string;
  mediums: string[];
  /** Each medium's classes and timing; empty until the school has filled them in. */
  plans: MediumPlan[];
};

/** A class of a medium: the sections it starts with (0 = none) and the seats of each (of the class itself when it has none). */
export interface PlanClass {
  name: string;
  sections: number;
  seats: number;
  /** Where the class sits ("101"): the room of its first section once the school is approved. Empty or missing: none. */
  room?: string | null;
}

/** One medium of a board, as saved: its classes and its timing. */
export interface MediumPlan {
  medium: string;
  lowestClass: string;
  highestClass: string;
  seniorStreams: string[];
  classes: PlanClass[];
  week: { days: number[]; usual: Slot[]; saturday: Slot[] | null };
}

/** The same while it is being filled in: a day is still the few numbers a head knows (see utils/timings.ts). */
export interface MediumPlanDraft {
  medium: string;
  lowestClass: string;
  highestClass: string;
  seniorStreams: string[];
  classes: PlanClass[];
  days: number[];
  usual: DaySetup;
  saturday: DaySetup | null;
}

/** A board while the form is being filled in. */
export type BoardDraft = Omit<BoardEntry, "plans"> & { plans: MediumPlanDraft[] };

/** Where a branch other than the first is and how to reach it, named like the School Details boxes. `key` is "" for one not saved yet. */
export interface BranchDetails {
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
  /** The map pin, as text; absent or "" when none was set. */
  latitude?: string;
  longitude?: string;
}

/** The boards of a branch other than the first, as saved. */
export interface BranchBoards {
  key: string;
  branchName: string;
  boards: BoardEntry[];
}

/** The same while the form is being filled in. */
export interface BranchBoardsDraft {
  key: string;
  branchName: string;
  boards: BoardDraft[];
}

/** The onboarding answers, exactly as the API returns and accepts them. Empty boxes are "" or null. */
export interface SchoolSteps {
  1: {
    schoolName: string;
    schoolType: string | null;
    /** Every board the school follows, each with its medium(s). Empty until the school adds one. */
    boards: BoardEntry[];
    /** The boards of every other branch, in the order of `steps[2].branches` (a branch not filled in yet has none). */
    branchBoards?: BranchBoards[];
    /** The first and the last class the school runs. */
    lowestClass: string | null;
    highestClass: string | null;
    approxStudents: number | null;
    /** 1-12: the month the academic year starts in (read from its start date). */
    sessionStartMonth: number;
    /** The school's first academic year as named in the form: calendar days "2026-04-01", "" until saved. */
    academicYear: AcademicYearDraft;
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
    /** Not every state has divisions; "" when the school has none to name. */
    division: string;
    district: string;
    /** The map pin, as text; absent when none was set. */
    latitude?: string;
    longitude?: string;
    /** The 10 digits after +91. */
    schoolPhone: string;
    schoolEmail: string;
    website: string;
    /** What the first branch is called; "" for a school with one branch. */
    branchName?: string;
    /** The school's other branches; empty for a school with one. */
    branches?: BranchDetails[];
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

export interface OnboardingState {
  approvalStatus: ApprovalStatus;
  onboarding: OnboardingProgress;
  rejectionReason: string | null;
  steps: SchoolSteps;
}

/** A branch other than the first, as Settings changes it or adds it: its boxes without the key. */
export type BranchPlaceInput = Omit<BranchDetails, "key">;

/**
 * A branch added after approval: where it is and its boards (each medium with its classes and timing, as the API takes them).
 * `mainBranchName` names the branch the school has, the first time it gets a second one.
 */
export interface AddBranchInput {
  mainBranchName?: string;
  branch: BranchPlaceInput;
  boards: unknown[];
}

/** Public school details that an approved school administrator can update from School Details. */
export interface UpdateSchoolProfileInput {
  /** Renames the first branch; only for a school with more than one. */
  branchName?: string;
  schoolName: string;
  schoolType: string;
  approxStudents: number;
  udiseCode: string;
  establishedYear: number | null;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  division: string;
  district: string;
  pincode: string;
  /** The map pin; "" takes it away. */
  latitude?: string;
  longitude?: string;
  schoolPhone: string;
  schoolEmail: string;
  website: string;
}
