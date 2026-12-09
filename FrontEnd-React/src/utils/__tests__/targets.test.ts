import { describe, expect, it } from "vitest";
import { changesSaved, draftOf, isChanged, lineProblem, linesOf, targetLock, targetText, topicsText } from "../targets";

/** Subject targets (docs/teaching-progress.md > Targets): the words of a target and what a save changes. */

const ROW = {
  targetId: "t1",
  lines: [
    { id: "a", chapters: 4, by: "2026-09-30", when: "month_end" as const },
    { id: "b", chapters: 1, by: "2026-11-30", when: "before_half_yearly_exam" as const },
  ],
};

describe("subject targets", () => {
  it("says a target and the topics done in plain words", () => {
    expect(targetText(ROW.lines[0])).toBe("4 chapters by 30 Sep");
    expect(targetText(ROW.lines[1])).toBe("1 chapter by 30 Nov");
    expect(topicsText({ topicsDone: 3, topicsTotal: 8 })).toBe("3 of 8 topics done");
    expect(topicsText({ topicsDone: 0, topicsTotal: 0 })).toBeNull();
  });

  it("a new line is not a change of what was saved; moving or taking one off is", () => {
    const draft = draftOf(ROW);
    expect(isChanged(ROW, draft)).toBe(false);
    const added = [...draft, { key: "n", chapters: "2", by: "2027-01-31", when: "month_end" as const }];
    expect(changesSaved(ROW, added)).toBe(false);
    expect(isChanged(ROW, added)).toBe(true);
    expect(changesSaved(ROW, [{ ...draft[0], by: "2026-10-15" }, draft[1]])).toBe(true);
    expect(changesSaved(ROW, [draft[0]])).toBe(true);
  });

  it("checks a line before it is sent, and sends saved lines with their id", () => {
    expect(lineProblem({ key: "n", chapters: "", by: "2026-09-30", when: "month_end" })).toBe("Enter 1 to 60 chapters");
    expect(lineProblem({ key: "n", chapters: "3", by: "", when: "month_end" })).toBe("Choose the target date");
    expect(lineProblem({ key: "n", chapters: "3", by: "2026-09-30", when: "" })).toBe("Choose when");
    expect(linesOf([...draftOf(ROW).slice(0, 1), { key: "n", chapters: "2", by: "2027-01-31", when: "month_end" }])).toEqual([
      { id: "a", chapters: 4, by: "2026-09-30", when: "month_end" },
      { chapters: 2, by: "2027-01-31", when: "month_end" },
    ]);
    expect(targetLock(ROW)).toEqual({ kind: "subject_target", targetId: "t1", part: "targets" });
  });
});
