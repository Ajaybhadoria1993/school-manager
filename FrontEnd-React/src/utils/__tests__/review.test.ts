import { describe, expect, it } from "vitest";
import { boardNames, boardsByBranch, buildSignals, schoolClassRange } from "../review";
import type { SchoolReview } from "../../types";

const entry = (board: string, affiliationNumber: string, lowestClass: string, highestClass: string) => ({
  board,
  stateBoard: "",
  otherBoard: "",
  affiliationNumber,
  mediums: ["English"],
  plans: [{ medium: "English", lowestClass, highestClass }],
});

/** Two branches: the first CBSE up to Class 5, the second ICSE up to Class 12. */
const school = (udise: string, secondUdise: string, secondNumber = "") =>
  ({
    admin: null,
    steps: {
      1: { boards: [entry("CBSE", "1030001", "Nursery", "5")], branchBoards: [{ key: "b1", branchName: "Palasia", boards: [entry("ICSE", secondNumber, "1", "12")] }], udiseCode: udise, lowestClass: "Nursery", highestClass: "5", establishedYear: null },
      2: { website: "", branches: [{ key: "b1", udiseCode: secondUdise }] },
      3: { alternateMobile: "" },
      4: { confirmed: true },
    },
  }) as unknown as SchoolReview;

const signal = (data: SchoolReview, id: string) => buildSignals(data).find((s) => s.id === id);

describe("the review of a school with branches", () => {
  it("names the boards of every branch, and runs from the lowest to the highest class of any of them", () => {
    const data = school("", "");
    expect(boardsByBranch(data.steps).map((list) => list.map((b) => b.board))).toEqual([["CBSE"], ["ICSE"]]);
    expect(boardNames(data.steps)).toEqual(["CBSE", "ICSE"]);
    expect(schoolClassRange(data.steps)).toEqual({ lowest: "Nursery", highest: "12" });
  });

  it("counts every branch's affiliation numbers and UDISE+ codes", () => {
    expect(signal(school("", ""), "affiliation")).toMatchObject({ state: "warn", hint: "1 of 2 boards have one" });
    expect(signal(school("", "", "2045"), "affiliation")).toMatchObject({ state: "ok", hint: "Given for all 2 boards" });
    expect(signal(school("", ""), "udise")).toMatchObject({ state: "warn", hint: "Not given" });
    expect(signal(school("23260100001", ""), "udise")).toMatchObject({ state: "warn", hint: "1 of 2 branches have one" });
    expect(signal(school("23260100001", "23260100002"), "udise")).toMatchObject({ state: "ok", hint: "Given for all 2 branches" });
  });
});
