import { ApiError } from "../../../utils/ApiError";

/**
 * What protects a class test once marks are in (2026-12-29, the owner: "har cheez 15 min"; before, two changes and then final, for everyone). The server
 * keeps the rule, so the website and the phone agree; the screens only read each child's `locked` and the test's `detailsOpen`.
 *
 * - **Marks:** the first entry of a child is free. Whoever entered it may change it (a different mark, absent, or taken away) for 15 minutes; then it takes
 *   a request the school admin accepted (docs/requests.md, `test_marks`). The school admin changes marks that are in at any time. Every change is kept
 *   with who and when (`markLog`).
 * - **The day, the topic and what it is out of:** change until the test is held. Closed once marks are in, or once the test's day has passed.
 */
/** Two people saving the marks of one test at the same moment (its teacher, the school admin): the second was made looking at what is no longer there. */
export const MARKS_SAVED_MEANWHILE = () => ApiError.conflict("The marks were saved from another place a moment ago. Open them again and check.", "MARKS_SAVED_MEANWHILE");

export const TEST_LOCKED = () =>
  ApiError.conflict("This test has been held, so its day, topic and what it is out of cannot be changed any more. Take it away and set a new one if it did not happen.", "TEST_LOCKED");
