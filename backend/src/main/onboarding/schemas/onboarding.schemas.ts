import { z } from "zod";
import {
  BOARDS,
  BRANCH_KEY,
  CLASS_LEVELS,
  defaultBranchName,
  DESIGNATIONS,
  INDIAN_STATES,
  MAX_BOARDS,
  MAX_OTHER_BRANCHES,
  MEDIUMS,
  OTHER_CHOICE,
  SCHOOL_TYPES,
  STATE_BOARDS,
  STATE_BOARD_CHOICE,
} from "../../tenants/constants";
import { academicYearInputSchema } from "../../academics/schemas/academicYear.schemas";
import { INDIAN_MOBILE, optional, phoneNumber } from "../../../utils/formFields";
import { mediumPlanSchema } from "./mediumPlan.schemas";
import { schoolNameSchema } from "../../../utils/schoolName";

const currentYear = new Date().getFullYear();

/** The ticked values of a multiple choice, each once, in the order the form lists them. */
const inFormOrder =
  <T extends string>(order: readonly T[]) =>
  (picked: T[]) =>
    order.filter((value) => picked.includes(value));

const classIndex = (c: (typeof CLASS_LEVELS)[number]) => CLASS_LEVELS.indexOf(c);

/** One board the school follows, with the medium(s) it is taught in and its own affiliation number. */
const boardEntrySchema = z
  .object({
    board: z.enum(BOARDS, { message: "Choose the board" }),
    // "" and null mean "none": only a "State Board" entry needs one, and only "Other" needs a name.
    stateBoard: optional(z.enum(STATE_BOARDS, { message: "Choose a state board from the list" })),
    otherBoard: optional(z.string().trim().min(2, "Enter the name of the board").max(80).regex(/^[^<>]*$/, "This cannot contain < or >")),
    affiliationNumber: optional(z.string().trim().max(50).regex(/^[^<>]*$/, "This cannot contain < or >")),
    mediums: z
      .array(z.enum(MEDIUMS, { message: "Choose a medium from the list" }), {
        required_error: "Choose at least one medium",
        invalid_type_error: "Choose at least one medium",
      })
      .min(1, "Choose at least one medium")
      .transform(inFormOrder(MEDIUMS)),
    // Each medium's classes and timing. An empty list is said as "fill them in", like a plan that is missing.
    plans: z.array(mediumPlanSchema).default([]),
  })
  .superRefine((entry, ctx) => {
    if (entry.board === STATE_BOARD_CHOICE && !entry.stateBoard) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["stateBoard"], message: "Choose the state board" });
    }
    if (entry.board === OTHER_CHOICE && !entry.otherBoard) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["otherBoard"], message: "Enter the name of the board" });
    }
    // Exactly one plan for each medium the board is taught in.
    const planned = entry.plans.map((p) => p.medium);
    if (entry.mediums.length > 0 && (planned.length !== entry.mediums.length || entry.mediums.some((m) => !planned.includes(m)))) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["plans"], message: "Fill in the classes and timing of every medium" });
    }
  })
  // A state board or a board name only means something for its own kind of entry.
  .transform((entry) => ({
    board: entry.board,
    ...(entry.board === STATE_BOARD_CHOICE && entry.stateBoard ? { stateBoard: entry.stateBoard } : {}),
    ...(entry.board === OTHER_CHOICE && entry.otherBoard ? { otherBoard: entry.otherBoard } : {}),
    ...(entry.affiliationNumber ? { affiliationNumber: entry.affiliationNumber } : {}),
    mediums: entry.mediums,
    plans: entry.mediums.flatMap((medium) => entry.plans.filter((p) => p.medium === medium)),
  }));

/** The school itself: what it is, how big, its numbers. */
const schoolShape = {
  schoolName: schoolNameSchema(),
  schoolType: z.enum(SCHOOL_TYPES, { message: "Choose the type of school" }),
  approxStudents: z.coerce
    .number({ message: "Enter the number of students" })
    .int("Enter a whole number")
    .min(1, "Enter the number of students")
    .max(99999, "Enter at most 5 digits"),
  udiseCode: optional(z.string().trim().regex(/^\d{11}$/, "UDISE+ code is 11 digits")),
  establishedYear: optional(
    z.coerce
      .number({ message: "Enter a valid year" })
      .int("Enter a valid year")
      .min(1800, "Enter a valid year")
      .max(currentYear, "The year cannot be in the future")
  ),
};

/** Where it is and how to reach it. */
const addressShape = {
  addressLine1: z.string().trim().min(3, "Enter the street address").max(200).regex(/^[^<>]*$/, "This cannot contain < or >"),
  addressLine2: optional(z.string().trim().max(200).regex(/^[^<>]*$/, "This cannot contain < or >")),
  city: z.string().trim().min(2, "Enter the city").max(80).regex(/^[^<>]*$/, "This cannot contain < or >"),
  state: z.enum(INDIAN_STATES, { message: "Choose the state" }),
  division: z.string().trim().min(2, "Enter the division").max(80).regex(/^[^<>]*$/, "This cannot contain < or >"),
  district: z.string().trim().min(2, "Enter the district").max(80).regex(/^[^<>]*$/, "This cannot contain < or >"),
  pincode: z.string().trim().regex(/^\d{6}$/, "PIN code is 6 digits"),
  // The pin on the map (from "Use my location", a search or a drag). Optional; kept only when both are given.
  latitude: optional(z.coerce.number({ message: "Set the pin on the map again" }).min(-90, "Set the pin on the map again").max(90, "Set the pin on the map again")),
  longitude: optional(z.coerce.number({ message: "Set the pin on the map again" }).min(-180, "Set the pin on the map again").max(180, "Set the pin on the map again")),
  schoolPhone: phoneNumber("Enter a 10-digit phone number"),
  schoolEmail: z.string().trim().toLowerCase().email("Enter a valid email address").max(254),
  website: optional(z.string().trim().url("Enter a full web address, like https://school.in").max(200)),
};

/** A branch's name is optional (it is then "Branch 1", "Branch 2"); one that is typed has at least 2 letters. */
const branchNameSchema = z.string().trim().min(2, "Enter at least 2 letters").max(80, "Keep the branch name under 80 letters").regex(/^[^<>]*$/, "This cannot contain < or >");

/** A branch other than the first: its own name, address, contact and UDISE+ code. `key` is missing for a branch the form has just added. */
const otherBranchSchema = z.object({
  key: optional(z.string().regex(BRANCH_KEY, "Unknown branch")),
  branchName: optional(branchNameSchema),
  ...addressShape,
  udiseCode: schoolShape.udiseCode,
});

/**
 * Step 1: the school and where it is: its name, type, size and numbers, its address and how to reach it. A school with more than one
 * branch: the boxes above are its first branch (named by `branchName`), and `branches` are the others, each with its own address.
 */
export const step1Schema = z
  .object({
    ...schoolShape,
    ...addressShape,
    branchName: optional(branchNameSchema),
    branches: z
      .array(otherBranchSchema, { invalid_type_error: "Unknown branches" })
      .max(MAX_OTHER_BRANCHES, `A school can have at most ${MAX_OTHER_BRANCHES + 1} branches`)
      .default([]),
  })
  .superRefine((d, ctx) => {
    if (d.branches.length === 0) return;
    // Two branches with one name could not be told apart in the top bar (an empty name counts as what it will be called).
    const seen = new Set<string>([(d.branchName ?? defaultBranchName(0)).toLowerCase()]);
    const keys = new Set<string>();
    d.branches.forEach((branch, i) => {
      const name = (branch.branchName ?? defaultBranchName(i + 1)).toLowerCase();
      if (seen.has(name)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["branches", i, "branchName"], message: "Another branch has this name" });
      seen.add(name);
      if (branch.key && keys.has(branch.key)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["branches", i, "key"], message: "Unknown branch" });
      if (branch.key) keys.add(branch.key);
    });
  })
  .transform((d) => ({
    ...d,
    branchName: d.branches.length > 0 ? (d.branchName ?? defaultBranchName(0)) : undefined,
    branches: d.branches.map((branch, i) => ({ ...branch, branchName: branch.branchName ?? defaultBranchName(i + 1) })),
  }));

/**
 * Step 2: the academic year (name, first and last day: the school's own dates) and what the school runs in it: every board, with the
 * medium(s) it is taught in, and for each medium its classes, sections, seats and timing. The month the session starts in is read from the
 * year's start date, and the school's first and last class from its mediums, so none can disagree with what was typed.
 */
/** The boards of one branch: at least one, each once (the same state board, the same "Other" board twice is a slip, not a second answer). */
const boardsSchema = z
  .array(boardEntrySchema, { required_error: "Add at least one board", invalid_type_error: "Add at least one board" })
  .min(1, "Add at least one board")
  .max(MAX_BOARDS, `A school can list at most ${MAX_BOARDS} boards`)
  .superRefine((boards, ctx) => {
    const seen = new Set<string>();
    boards.forEach((entry, index) => {
      const detail = entry.stateBoard ?? entry.otherBoard?.toLowerCase() ?? "";
      const key = `${entry.board}|${detail}`;
      if (seen.has(key)) {
        const part = entry.stateBoard ? "stateBoard" : entry.otherBoard ? "otherBoard" : "board";
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [index, part],
          message: entry.stateBoard ? "This state board is already added" : "This board is already added",
        });
      }
      seen.add(key);
    });
  });

export const step2Schema = z
  .object({
    academicYear: academicYearInputSchema,
    /** The first branch's boards (the only one, for most schools). */
    boards: boardsSchema,
    /** The other branches' boards, by the branch's key: one for every branch step 1 saved (the service checks the keys). */
    branchBoards: z
      .array(z.object({ key: z.string().regex(BRANCH_KEY, "Unknown branch"), boards: boardsSchema }), { invalid_type_error: "Unknown branches" })
      .max(MAX_OTHER_BRANCHES)
      .default([]),
    // Accepted from older clients but not used: the saved month always comes from the academic year's start date.
    sessionStartMonth: optional(z.coerce.number({ message: "Choose a month" }).int().min(1, "Choose a month").max(12, "Choose a month")),
  })
  .transform((d) => {
    const plans = d.boards.flatMap((entry) => entry.plans);
    const lows = plans.map((p) => classIndex(p.lowestClass));
    const highs = plans.map((p) => classIndex(p.highestClass));
    return {
      ...d,
      sessionStartMonth: d.academicYear.startDate.getUTCMonth() + 1,
      lowestClass: CLASS_LEVELS[Math.min(...lows)],
      highestClass: CLASS_LEVELS[Math.max(...highs)],
    };
  });

/**
 * An approved school's own details (Settings > School details): the school, and its first branch's address and contact. `branchName`
 * renames the first branch of a school that has more than one; the other branches are changed one by one (`branchPlaceSchema`).
 */
export const profileSchema = z.object({ ...schoolShape, ...addressShape, branchName: optional(branchNameSchema) });
export type ProfileInput = z.infer<typeof profileSchema>;

/** A branch other than the first after approval (Settings > School details): its name, address, contact and UDISE+ code. */
export const branchPlaceSchema = otherBranchSchema.omit({ key: true });

export const branchKeyParamSchema = z.object({ key: z.string().regex(BRANCH_KEY, "Unknown branch") });

/**
 * A branch added after approval: where it is, and its boards (each medium with its classes, sections, seats and timing), built at once in
 * the running academic year. `mainBranchName` names the branch the school already has, the first time it gets a second one.
 */
export const addBranchSchema = z.object({
  mainBranchName: optional(branchNameSchema),
  branch: branchPlaceSchema,
  boards: boardsSchema,
});

/** Step 3: the person registering. They become the school's administrator; "role" is only what they are called in the school. */
export const step3Schema = z
  .object({
    adminName: z.string().trim().min(2, "Enter your full name").max(100).regex(/^[^<>]*$/, "This cannot contain < or >"),
    designation: z.enum(DESIGNATIONS, { message: "Choose your role in the school" }),
    mobile: phoneNumber("Enter a 10-digit mobile number", INDIAN_MOBILE),
    alternateMobile: optional(phoneNumber("Enter a 10-digit mobile number", INDIAN_MOBILE)),
  })
  .superRefine((d, ctx) => {
    // Both numbers are already in their one written form here (+91 and a leading 0 taken off), so equal means the same number.
    if (d.alternateMobile && d.alternateMobile === d.mobile) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["alternateMobile"], message: "The alternate number must be different from your mobile number" });
    }
  })
  // Only the five roles are offered (2026-12-14): nothing is written in, and an older "Other" role's words are dropped.
  .transform((d) => ({ ...d, designationOther: undefined as string | undefined }));

/** Step 4: the declaration before submitting. */
export const step4Schema = z.object({
  confirmed: z.literal(true, { message: "Please confirm that the information is correct" }),
});

export const stepParamSchema = z.object({
  step: z.coerce.number().int().min(1).max(4),
});

export type Step1Input = z.infer<typeof step1Schema>;
export type BranchPlaceInput = z.infer<typeof branchPlaceSchema>;
export type AddBranchInput = z.infer<typeof addBranchSchema>;
export type Step2Input = z.infer<typeof step2Schema>;
export type Step3Input = z.infer<typeof step3Schema>;
