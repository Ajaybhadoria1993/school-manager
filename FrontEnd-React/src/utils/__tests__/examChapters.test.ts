import { describe, expect, it } from "vitest";
import type { ChaptersState, MyExamPaper } from "../../types";
import { chaptersStatus, filterPapers } from "../examChapters";

const state = (over: Partial<ChaptersState> = {}): ChaptersState => ({ approved: null, ...over });
const paper = (id: string, date: string, startTime: string, className: string, chapters: ChaptersState): MyExamPaper => ({
  paperId: id,
  classId: className,
  className,
  subject: { id: "s", name: "English" },
  date,
  startTime,
  endTime: "12:00",
  reportTime: null,
  holiday: null,
  rooms: [],
  chapters,
});

describe("exam chapters", () => {
  it("are written or not; photos alone count as written", () => {
    expect(chaptersStatus(state())).toBe("none");
    expect(chaptersStatus(state({ approved: "Ch 1" }))).toBe("written");
    expect(chaptersStatus(state({ approved: "" }))).toBe("written");
  });

  it("papers are in the order they are sat, filtered by written or not", () => {
    const papers = [
      paper("a", "2027-02-16", "09:00", "Class 5", state({ approved: "Ch 1" })),
      paper("b", "2027-02-15", "11:00", "Class 10", state()),
      paper("c", "2027-02-15", "11:00", "Class 9", state({ approved: "Ch 1" })),
      paper("d", "2027-02-15", "09:00", "Class 5", state()),
    ];
    expect(filterPapers(papers, "all").map((p) => p.paperId)).toEqual(["d", "c", "b", "a"]);
    expect(filterPapers(papers, "written").map((p) => p.paperId)).toEqual(["c", "a"]);
    expect(filterPapers(papers, "none").map((p) => p.paperId)).toEqual(["d", "b"]);
  });
});
