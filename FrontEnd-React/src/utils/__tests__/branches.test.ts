import { describe, expect, it } from "vitest";
import { branchBoardsDrafts, branchNameErrors, emptyBranch, firstBranchWithProblem, placeErrors, problemsByBranch } from "../branches";

const board = { board: "CBSE", stateBoard: "", otherBoard: "", affiliationNumber: "", mediums: ["English"], plans: [] };

describe("branches of a school", () => {
  it("checks a branch's address under its own boxes", () => {
    expect(Object.keys(placeErrors(emptyBranch(), "branches.0.")).sort()).toEqual([
      "branches.0.addressLine1",
      "branches.0.city",
      "branches.0.district",
      "branches.0.division",
      "branches.0.pincode",
      "branches.0.schoolEmail",
      "branches.0.schoolPhone",
      "branches.0.state",
    ]);
  });

  it("names are optional; a typed one has 2 letters or more, and no two branches share one", () => {
    expect(branchNameErrors("", [])).toEqual({});
    expect(branchNameErrors("", [{ ...emptyBranch(), branchName: "" }])).toEqual({});
    expect(branchNameErrors("a", [{ ...emptyBranch(), branchName: "Palasia" }])).toEqual({ branchName: "Enter at least 2 letters." });
    expect(branchNameErrors("Branch 2", [emptyBranch()])).toEqual({ "branches.0.branchName": "Another branch has this name." });
    expect(branchNameErrors("Palasia", [{ ...emptyBranch(), branchName: " palasia " }])).toEqual({ "branches.0.branchName": "Another branch has this name." });
  });

  it("knows which branch a box belongs to", () => {
    expect(firstBranchWithProblem(["branches.1.city", "branches.0.pincode"])).toBe(1);
    expect(firstBranchWithProblem(["city", "branches.0.city"])).toBe(0);
    expect(firstBranchWithProblem(["_form"])).toBeNull();
    expect(problemsByBranch(["branchBoards.1.boards.0.mediums"], 3, "branchBoards")).toEqual([false, false, true]);
  });

  it("matches a draft of the other branches' boards to the branches that are saved", () => {
    const saved = [
      { key: "b1", branchName: "Palasia", boards: [] },
      { key: "b2", branchName: "Rau", boards: [board] },
    ];
    const draft = [
      { key: "b1", branchName: "Old name", boards: [{ ...board, plans: [] }] },
      { key: "gone", branchName: "Gone", boards: [] },
    ];
    const rows = branchBoardsDrafts(saved, draft);
    expect(rows.map((r) => [r.key, r.branchName, r.boards.length])).toEqual([
      ["b1", "Palasia", 1],
      ["b2", "Rau", 1],
    ]);
    // A branch with nothing saved or typed starts with one empty board.
    expect(branchBoardsDrafts([{ key: "b3", branchName: "Mhow", boards: [] }])[0].boards).toEqual([expect.objectContaining({ board: "", mediums: [] })]);
  });
});
