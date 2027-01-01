import type { GradeBand } from "../types";

/** The scale a school has until it sets its own (the server's `GRADE_BANDS` and `PASS_PERCENT`): each grade and where it starts, best first. */
export const USUAL_GRADES: GradeBand[] = [
  { min: 90, grade: "A+" },
  { min: 80, grade: "A" },
  { min: 70, grade: "B+" },
  { min: 60, grade: "B" },
  { min: 50, grade: "C+" },
  { min: 40, grade: "C" },
  { min: 33, grade: "D" },
  { min: 0, grade: "F" },
];
export const USUAL_PASS = 33;
export const MAX_GRADES = 12;
/** "A++" is the longest a grade can be (the owner, 2027-01-01). */
export const MAX_GRADE_LETTERS = 3;
