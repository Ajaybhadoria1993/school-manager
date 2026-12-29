import { describe, expect, it } from "vitest";
import { diaryStamp, diaryTime } from "../diaryEdits";

describe("the day and time it was written", () => {
  it("is shown in India's time", () => {
    // 05:02 UTC is 10:32 am in India.
    expect(diaryStamp("2026-12-06T05:02:00.000Z")).toBe("6 Dec, 10:32 am");
    expect(diaryStamp("2026-12-06T18:30:00.000Z")).toBe("7 Dec, 12:00 am");
    expect(diaryTime("2026-12-06T05:02:00.000Z")).toBe("10:32 am");
  });
});
