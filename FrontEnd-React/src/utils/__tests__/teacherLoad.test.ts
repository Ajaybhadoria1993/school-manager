import { describe, expect, it } from "vitest";
import { givenThisYear } from "../teacherLoad";

describe("what a teacher was given this year", () => {
  it("counts classes and periods, and says nothing yet when there is nothing", () => {
    expect(givenThisYear({ sections: 0, periodsAllotted: 0 }, [])).toBe("Nothing yet");
    expect(givenThisYear({ sections: 1, periodsAllotted: 30 }, [])).toBe("1 class · 30 periods a week");
    expect(givenThisYear({ sections: 2, periodsAllotted: 12 }, [])).toBe("2 classes · 12 periods a week");
  });

  it("names the classes a helper teacher was given", () => {
    expect(givenThisYear({ sections: 0, periodsAllotted: 0 }, ["Nursery - A"])).toBe("Helper teacher of Nursery - A");
    expect(givenThisYear({ sections: 1, periodsAllotted: 6 }, ["LKG - A", "UKG - A"])).toBe("1 class · 6 periods a week · Helper teacher of LKG - A, UKG - A");
  });
});
