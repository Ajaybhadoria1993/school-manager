import { describe, expect, it } from "vitest";
import { chapterNames, chaptersOf, formOf, formProblems, inputOf, listWith, listWithout, targetText, syllabusText } from "../targets";

/** Subject targets (docs/teaching-progress.md > Targets): the words of a target, its window's checks and what a save sends. */

const OLD = { id: "a", chapters: 4, by: "2026-09-30", when: "month_end" as const };
const NEW = { id: "b", chapters: 3, from: 5, to: 7, names: ["Poems", "", "Letters"], by: "2026-11-30", when: "before_half_yearly_exam" as const };

describe("subject targets", () => {
  it("says a target and the chapters done in plain words", () => {
    expect(targetText(OLD)).toBe("4 chapters by 30 Sep");
    expect(targetText(NEW)).toBe("Chapter 5 to 7 by 30 Nov");
    expect(targetText({ ...NEW, from: 5, to: 5 })).toBe("Chapter 5 by 30 Nov");
    expect(chapterNames(NEW)).toEqual(["5. Poems", "7. Letters"]);
    expect(syllabusText({ topicsDone: 3, topicsTotal: 8 })).toBe("3 of 8 chapters done");
    expect(syllabusText({ topicsDone: 0, topicsTotal: 0 })).toBeNull();
  });

  it("checks the boxes one by one", () => {
    expect(formProblems(formOf())).toEqual({ from: "Enter the first chapter", to: "Enter the last chapter", by: "Choose the target date", when: "Choose when" });
    expect(formProblems({ ...formOf(NEW), to: "2" })).toEqual({ to: "5 or more" });
    expect(formProblems(formOf(NEW))).toEqual({});
    expect(chaptersOf({ from: "3", to: "2" })).toEqual([]);
  });

  it("keeps a name with its chapter when the range changes, and sends the whole list", () => {
    const form = { ...formOf(NEW), from: "7", to: "8" };
    expect(inputOf(form, "b")).toEqual({ id: "b", from: 7, to: 8, names: ["Letters", ""], by: "2026-11-30", when: "before_half_yearly_exam" });
    expect(listWith([OLD, NEW], inputOf(form, "b"))[0]).toEqual({ id: "a", chapters: 4, by: "2026-09-30", when: "month_end" });
    expect(listWithout([OLD, NEW], "a")).toEqual([{ id: "b", from: 5, to: 7, names: ["Poems", "", "Letters"], by: "2026-11-30", when: "before_half_yearly_exam" }]);
  });
});
