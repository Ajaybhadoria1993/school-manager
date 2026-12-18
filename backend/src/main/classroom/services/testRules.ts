import { ApiError } from "../../../utils/ApiError";

/**
 * What protects a class test once marks are in (2026-12-18, the owner: "class test mein 2 baar edit ho sakte hain fir lock, request ki zarurat nahi"). The server
 * keeps the rule, so the website and the phone agree; the screens only read `editsLeft`, `locked` and `detailsOpen` from the test.
 *
 * - **Marks:** the first entry of a child is free. After that the teacher may change marks (a different mark, absent, or a mark taken away) in `MAX_MARK_CHANGES`
 *   saves. A save that changes nothing counts for nothing, and neither does giving a mark to a child who has none yet. Then the marks are final: no request, no one.
 * - **The day, the topic and what it is out of:** change until the test is held. Closed once marks are in, or once the test's day has passed.
 */
export const MAX_MARK_CHANGES = 2;

export const MARKS_LOCKED = () => ApiError.conflict("The marks of this test have been changed twice, so they are final now.", "MARKS_LOCKED");
export const TEST_LOCKED = () =>
  ApiError.conflict("This test has been held, so its day, topic and what it is out of cannot be changed any more. Take it away and set a new one if it did not happen.", "TEST_LOCKED");
