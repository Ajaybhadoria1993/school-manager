import { describe, expect, it } from "vitest";
import { givenThisYear } from "../teacherLoad";

const post = (label: string, over: { isClassTeacher?: boolean; isMotherTeacher?: boolean; isHelper?: boolean } = {}) => ({ label, isClassTeacher: false, ...over });
const helps = (label: string) => post(label, { isHelper: true });
const heads = (label: string) => post(label, { isClassTeacher: true });
const mothers = (label: string) => post(label, { isClassTeacher: true, isMotherTeacher: true });
const NOTHING = { sections: 0, periodsAllotted: 0 };

describe("what a teacher was given this year", () => {
  it("counts classes and periods, and says nothing yet when there is nothing", () => {
    expect(givenThisYear(NOTHING, [])).toBe("Nothing yet");
    expect(givenThisYear({ sections: 1, periodsAllotted: 30 }, [])).toBe("1 class · 30 periods a week");
    expect(givenThisYear({ sections: 2, periodsAllotted: 12 }, [])).toBe("2 classes · 12 periods a week");
  });

  it("names the classes a helper teacher was given", () => {
    expect(givenThisYear(NOTHING, [helps("Nursery - A")])).toBe("Helper teacher of Nursery - A");
    expect(givenThisYear({ sections: 1, periodsAllotted: 6 }, [helps("LKG - A"), helps("UKG - A")])).toBe("1 class · 6 periods a week · Helper teacher of LKG - A, UKG - A");
  });

  it("names a Mother teacher's class: a class of theirs is not nothing, with no subject given to them", () => {
    expect(givenThisYear(NOTHING, [mothers("Nursery")])).toBe("Mother teacher of Nursery");
    expect(givenThisYear({ sections: 1, periodsAllotted: 4 }, [mothers("Nursery"), helps("LKG")])).toBe("1 class · 4 periods a week · Mother teacher of Nursery · Helper teacher of LKG");
  });

  it("names a class teacher's class only when no subject is given to them (their periods say it otherwise)", () => {
    expect(givenThisYear(NOTHING, [heads("Class 5A")])).toBe("Class teacher of Class 5A");
    expect(givenThisYear({ sections: 2, periodsAllotted: 12 }, [heads("Class 5A")])).toBe("2 classes · 12 periods a week");
  });
});
