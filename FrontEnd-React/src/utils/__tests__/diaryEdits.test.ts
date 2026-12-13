import { describe, expect, it } from "vitest";
import { confirmWords, diaryStamp, diaryTime } from "../diaryEdits";

/** When a diary can still be changed (2026-12-06): what Save says first, and the day and time it was written. */
describe("what Save says first", () => {
  const entry = { taught: "x" };
  it("a new page of today can be changed twice after it", () => {
    expect(confirmWords(null, 2)).toEqual({ title: "Save this?", message: "After saving you can edit it 2 more times, until the next school day." });
  });
  it("a change that leaves one more says so", () => {
    expect(confirmWords(entry, 2).message).toBe("After saving you can edit it once more, until the next school day.");
  });
  it("the last change, and a day gone by (written once), say it cannot be edited after", () => {
    expect(confirmWords(entry, 1).title).toBe("This is the last change");
    const past = confirmWords(null, 0);
    expect(past.title).toBe("Save once");
    expect(past.message).toContain("cannot be edited again");
  });
});

describe("the day and time it was written", () => {
  it("is shown in India's time", () => {
    // 05:02 UTC is 10:32 am in India.
    expect(diaryStamp("2026-12-06T05:02:00.000Z")).toBe("6 Dec, 10:32 am");
    expect(diaryStamp("2026-12-06T18:30:00.000Z")).toBe("7 Dec, 12:00 am");
    expect(diaryTime("2026-12-06T05:02:00.000Z")).toBe("10:32 am");
  });
});
