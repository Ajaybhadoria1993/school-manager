import { describe, expect, it } from "vitest";
import { chapterNow, chapterWords } from "../syllabus";

/** Which chapter of a class's subject is going on (docs/teaching-progress.md > Syllabus). */
const chapter = (number: number, name: string, done = false) => ({ number, name, done });
const words = (chapters: ReturnType<typeof chapter>[], current: { number: number; name: string } | null = null) => chapterWords(chapterNow({ chapters, current }));

describe("the chapter going on", () => {
  it("says there is nothing written yet", () => expect(words([])).toBe("No syllabus yet"));
  it("before anything is done or taught, the first is the next one", () => expect(words([chapter(1, "Numbers"), chapter(2, "Shapes")])).toBe("Next: 1. Numbers"));
  it("after one is done, the first not done is going on", () => expect(words([chapter(1, "Numbers", true), chapter(2, "Shapes"), chapter(3, "Time")])).toBe("Going on: 2. Shapes"));
  it("the one the class diary taught last is going on, whatever the order", () => expect(words([chapter(1, "Numbers"), chapter(2, "Shapes")], { number: 2, name: "Shapes" })).toBe("Going on: 2. Shapes"));
  it("says when all are done", () => expect(words([chapter(1, "Numbers", true)])).toBe("All chapters done"));
});
