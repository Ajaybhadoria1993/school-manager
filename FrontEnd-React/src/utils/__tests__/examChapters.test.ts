import { describe, expect, it } from "vitest";
import type { ChaptersState, MyExamPaper } from "../../types";
import { chaptersStatus, filterPapers } from "../examChapters";

const state = (over: Partial<ChaptersState> = {}): ChaptersState => ({ approved: null, waiting: null, declined: null, ...over });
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
  it("a waiting change comes first; a declined change over approved chapters still reads Approved", () => {
    expect(chaptersStatus(state())).toBe("none");
    expect(chaptersStatus(state({ waiting: "Ch 1" }))).toBe("waiting");
    expect(chaptersStatus(state({ approved: "Ch 1", waiting: "Ch 2" }))).toBe("waiting");
    expect(chaptersStatus(state({ approved: "Ch 1" }))).toBe("approved");
    expect(chaptersStatus(state({ approved: "Ch 1", declined: { text: "Ch 2", note: null } }))).toBe("approved");
    expect(chaptersStatus(state({ declined: { text: "Ch 2", note: null } }))).toBe("declined");
  });

  it("papers are in the order they are sat; Declined also finds a declined change over approved chapters", () => {
    const papers = [
      paper("a", "2027-02-16", "09:00", "Class 5", state({ approved: "Ch 1", declined: { text: "Ch 2", note: null } })),
      paper("b", "2027-02-15", "11:00", "Class 10", state()),
      paper("c", "2027-02-15", "11:00", "Class 9", state({ waiting: "Ch 1" })),
      paper("d", "2027-02-15", "09:00", "Class 5", state({ declined: { text: "Ch 2", note: null } })),
    ];
    expect(filterPapers(papers, "all").map((p) => p.paperId)).toEqual(["d", "c", "b", "a"]);
    expect(filterPapers(papers, "declined").map((p) => p.paperId)).toEqual(["d", "a"]);
    expect(filterPapers(papers, "approved").map((p) => p.paperId)).toEqual(["a"]);
    expect(filterPapers(papers, "none").map((p) => p.paperId)).toEqual(["b"]);
  });
});
