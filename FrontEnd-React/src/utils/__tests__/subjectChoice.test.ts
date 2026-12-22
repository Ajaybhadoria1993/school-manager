import { describe, expect, it } from "vitest";
import { ALL, NONE, NOT_CHOSEN, changedOf, groupValue, splitSubjects, takenOf, takesSingle, withGroup, withSingle, type Said } from "../subjectChoice";

const sanskrit = { id: "s", name: "Sanskrit", group: "Third language" };
const french = { id: "f", name: "French", group: "third language" };
const german = { id: "g", name: "German", group: "Third language" };
const maths = { id: "m", name: "Maths", group: null };
const members = [sanskrit, french];
const nothing: Said = { takes: [], notTaking: [] };

describe("who takes which subject", () => {
  it("splits the choices (one name, whatever its capitals) from the class's own subjects", () => {
    const { groups, single } = splitSubjects([maths, sanskrit, french]);
    expect(groups).toEqual([{ name: "Third language", members }]);
    expect(single).toEqual([maths]);
  });

  it("says what a choice's dropdown shows, and picking gives it back", () => {
    for (const value of [NOT_CHOSEN, "s", "f", ALL, NONE]) expect(groupValue(withGroup(nothing, members, value), members)).toBe(value);
    expect(takenOf(withGroup(nothing, members, "f"), members)).toEqual(["f"]);
  });

  it("does not give a child who chose a subject the one added to the choice later", () => {
    const chose = withGroup(nothing, members, "f");
    expect(takenOf(chose, [...members, german])).toEqual(["f"]);
  });

  it("keeps what was said of other subjects", () => {
    const said = withSingle(withGroup(nothing, members, "f"), "m", false);
    expect(takesSingle(said, "m")).toBe(false);
    expect(withGroup(said, members, NOT_CHOSEN)).toEqual({ takes: [], notTaking: ["m"] });
    expect(takesSingle(withSingle(said, "m", true), "m")).toBe(true);
  });

  it("sends only the children whose choices changed", () => {
    const child = (id: string) => ({ id, name: id, admissionNumber: id, rollNumber: 1, takes: [], chosen: ["f"], notTaking: ["s"], pending: [], marked: [] });
    expect(changedOf([child("a"), child("b")], { a: { takes: ["f"], notTaking: ["s"] }, b: { takes: ["s"], notTaking: ["f"] } })).toEqual([{ studentId: "b", takes: ["s"], notTaking: ["f"] }]);
    expect(changedOf([child("a")], {})).toEqual([]);
  });
});
