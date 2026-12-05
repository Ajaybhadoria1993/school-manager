import { describe, expect, it } from "vitest";
import { rowsOf, slabName, slabProblems, slabsOf } from "../subscription";

const SLABS = [{ upTo: 500, rate: 15 }, { upTo: null, rate: 12 }];

describe("the price slabs", () => {
  it("are named by the students they cover", () => {
    expect([slabName(SLABS, 0), slabName(SLABS, 1)]).toEqual(["1 to 500 students", "501 students and above"]);
    expect(slabName([{ upTo: null, rate: 15 }], 0)).toBe("Any number of students");
  });

  it("go to the boxes and back, the last with no end", () => {
    expect(slabsOf(rowsOf(SLABS))).toEqual(SLABS);
    expect(rowsOf([])).toEqual([{ upTo: "", rate: "" }]);
    expect(slabsOf([{ upTo: "900", rate: "9.5" }])).toEqual([{ upTo: null, rate: 9.5 }]);
  });

  it("say what is wrong before anything is asked or sent", () => {
    expect(slabProblems(SLABS)).toEqual([]);
    expect(slabProblems(slabsOf([{ upTo: "", rate: "" }]))).toEqual(["Enter the price for a student"]);
    expect(slabProblems([{ upTo: null, rate: 15 }, { upTo: null, rate: 12 }])).toEqual(["Say how many students this slab goes up to"]);
    expect(slabProblems([{ upTo: 500, rate: 15 }, { upTo: 400, rate: 12 }, { upTo: null, rate: 10 }])).toEqual(["Must be 501 or more"]);
  });
});
