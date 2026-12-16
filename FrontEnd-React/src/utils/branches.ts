import { STATES } from "../constants/schoolOptions";
import type { BoardDraft, BranchBoards, BranchBoardsDraft, BranchDetails } from "../types";
import { boardFromApi, boardToApi } from "./mediumPlans";
import { isEmail, isPhone, isPinCode, isUdise } from "./validators";

/**
 * A school can have more than one branch (backend: onboarding.schemas.ts, tenants/services/medium.service.ts). The first branch is the
 * school's own boxes; the others are `branches` on School Details and `branchBoards` on Academic Year and Class Sections, by their key.
 */
export const MAX_BRANCHES = 3;

/** What a branch is called while its name is left empty (the server calls it the same): by its place, the first one "Branch 1". */
export const defaultBranchName = (position: number): string => `Branch ${position + 1}`;

/** The boxes a new branch takes from the first one to begin with (its email is always the school's). */
export const SHARED_WITH_FIRST = ["schoolPhone", "website", "state", "division", "district", "city"] as const;

/** A branch the form has just added: its key is given by the server when School Details is saved. */
export const emptyBranch = (): BranchDetails => ({
  key: "",
  branchName: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  pincode: "",
  division: "",
  district: "",
  schoolPhone: "",
  schoolEmail: "",
  website: "",
  udiseCode: "",
});

/** The boxes of a branch's place that every branch has (the first branch's are the school's own boxes). */
export type PlaceValues = Pick<BranchDetails, "addressLine1" | "addressLine2" | "city" | "state" | "pincode" | "division" | "district" | "schoolPhone" | "schoolEmail" | "website" | "udiseCode" | "latitude" | "longitude">;

/** What is wrong with a branch's address and contact, by the name of the box after `prefix` ("" for the first branch, "branches.0." for the next). */
export function placeErrors(v: PlaceValues, prefix = ""): Record<string, string> {
  const next: Record<string, string> = {};
  if (v.addressLine1.trim().length < 3) next[`${prefix}addressLine1`] = "Enter the street address.";
  if (!STATES.includes(v.state as never)) next[`${prefix}state`] = "Choose the state.";
  if (v.division.trim().length < 2) next[`${prefix}division`] = "Enter the division.";
  if (v.district.trim().length < 2) next[`${prefix}district`] = "Enter the district.";
  if (v.city.trim().length < 2) next[`${prefix}city`] = "Enter the city.";
  if (!isPinCode(v.pincode)) next[`${prefix}pincode`] = "PIN code is 6 digits.";
  if (!isPhone(v.schoolPhone)) next[`${prefix}schoolPhone`] = "Enter a 10-digit phone number (for a landline, the STD code and the number).";
  if (!isEmail(v.schoolEmail)) next[`${prefix}schoolEmail`] = "Enter a valid email address.";
  if (v.website && !/^https?:\/\/\S+\.\S+/.test(v.website.trim())) next[`${prefix}website`] = "Enter a full web address, like https://school.in";
  if (v.udiseCode && !isUdise(v.udiseCode)) next[`${prefix}udiseCode`] = "UDISE+ code is 11 digits.";
  return next;
}

/** What is wrong with the branches' names: they are optional; a typed one has 2 letters or more, and no two branches share one. */
export function branchNameErrors(firstName: string, branches: readonly BranchDetails[]): Record<string, string> {
  const next: Record<string, string> = {};
  if (branches.length === 0) return next;
  const seen = new Set<string>();
  [firstName, ...branches.map((b) => b.branchName)].forEach((raw, i) => {
    const box = i === 0 ? "branchName" : `branches.${i - 1}.branchName`;
    const typed = raw.trim();
    const name = (typed || defaultBranchName(i)).toLowerCase();
    if (typed && typed.length < 2) next[box] = "Enter at least 2 letters.";
    else if (seen.has(name)) next[box] = "Another branch has this name.";
    seen.add(name);
  });
  return next;
}

/** The branch (0 the first) a box belongs to, by its name: "branches.1.city" is the third branch, "city" the first. */
export function branchOfPath(path: string, prefix = "branches"): number {
  const match = new RegExp(`^${prefix}\\.(\\d+)\\.`).exec(path);
  return match ? Number(match[1]) + 1 : 0;
}

/** The first branch (0 the first) that has a problem, or null. */
export function firstBranchWithProblem(paths: readonly string[], prefix = "branches"): number | null {
  const branches = paths.filter((p) => p !== "_form").map((p) => branchOfPath(p, prefix));
  return branches.length > 0 ? Math.min(...branches) : null;
}

/** For each of `count` branches, whether it has a problem. */
export function problemsByBranch(paths: readonly string[], count: number, prefix = "branches"): boolean[] {
  const found = new Set(paths.filter((p) => p !== "_form").map((p) => branchOfPath(p, prefix)));
  return Array.from({ length: count }, (_, i) => found.has(i));
}

/** One board row to start a branch that has none. */
const blankBoard = (): BoardDraft => ({ board: "", stateBoard: "", otherBoard: "", affiliationNumber: "", mediums: [], plans: [] });

/**
 * The boards of the other branches as the form fills them: one per branch School Details saved, in its order, each from what is saved
 * for it or, when there is an unsaved draft of it, the draft (a branch is known by its key, so a renamed one keeps what was typed).
 */
export function branchBoardsDrafts(saved: readonly BranchBoards[], draft?: readonly BranchBoardsDraft[]): BranchBoardsDraft[] {
  const typed = new Map((draft ?? []).map((b) => [b.key, b]));
  return saved.map((b) => ({
    key: b.key,
    branchName: b.branchName,
    boards: typed.get(b.key)?.boards ?? (b.boards.length > 0 ? b.boards.map(boardFromApi) : [blankBoard()]),
  }));
}

export const branchBoardsToApi = (rows: readonly BranchBoardsDraft[]) => rows.map((b) => ({ key: b.key, boards: b.boards.map(boardToApi) }));
