import { describe, expect, it } from "vitest";
import { topicNow, topicWords } from "../topics";

/** Which topic of a class's subject is going on (docs/teaching-progress.md > Topics). */
const topic = (number: number, name: string, done = false) => ({ number, name, done });
const words = (chapters: ReturnType<typeof topic>[], current: { number: number; name: string } | null = null) => topicWords(topicNow({ chapters, current }));

describe("the topic going on", () => {
  it("says there is nothing written yet", () => expect(words([])).toBe("No topics written"));
  it("before anything is done or taught, the first is the next one", () => expect(words([topic(1, "Numbers"), topic(2, "Shapes")])).toBe("Next: 1. Numbers"));
  it("after one is done, the first not done is going on", () => expect(words([topic(1, "Numbers", true), topic(2, "Shapes"), topic(3, "Time")])).toBe("Going on: 2. Shapes"));
  it("the one the class diary taught last is going on, whatever the order", () => expect(words([topic(1, "Numbers"), topic(2, "Shapes")], { number: 2, name: "Shapes" })).toBe("Going on: 2. Shapes"));
  it("says when all are done", () => expect(words([topic(1, "Numbers", true)])).toBe("All topics done"));
});
