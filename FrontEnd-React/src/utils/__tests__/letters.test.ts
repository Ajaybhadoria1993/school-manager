import { describe, expect, it } from "vitest";
import { fillLetter, letterDay, letterWords } from "../letters";

describe("writing a letter from a template", () => {
  const template = ["Dear {name},", "", "You join {school name} as {post} from {joining date}.", "", "Salary: {salary}", "Probation: {probation}", "", "Welcome, {Name}."].join("\n");
  const values = { name: "Meena Singh", "school name": "Sunrise Public School", post: "PGT", "joining date": "1 April 2026", salary: "Rs. 25,000", probation: "6 months" };

  it("puts the person's words in, however the word is written in the brackets", () => {
    expect(fillLetter(template, values)).toBe(
      ["Dear Meena Singh,", "", "You join Sunrise Public School as PGT from 1 April 2026.", "", "Salary: Rs. 25,000", "Probation: 6 months", "", "Welcome, Meena Singh."].join("\n")
    );
  });

  it("leaves out the line of a salary or a probation that was not written, without a hole where it was", () => {
    expect(fillLetter(template, { ...values, salary: "", probation: " " })).toBe(["Dear Meena Singh,", "", "You join Sunrise Public School as PGT from 1 April 2026.", "", "Welcome, Meena Singh."].join("\n"));
  });

  it("keeps the gap of something the letter cannot do without, so it is seen and filled", () => {
    expect(fillLetter("From {joining date} to {last working day}.", { "joining date": "", "last working day": "" })).toBe("From {joining date} to {last working day}.");
    expect(fillLetter("Dear {someone},", values)).toBe("Dear {someone},");
  });

  it("writes a day in words, and nothing for no day", () => {
    expect(letterDay("2026-06-12")).toBe("12 June 2026");
    expect(letterDay("")).toBe("");
    expect(letterDay("2026-6")).toBe("");
  });

  it("has a value for every word a template may use", () => {
    expect(
      letterWords({ name: "Dev", employeeCode: null }, "Sunrise", { post: " TGT ", joiningDate: "2024-04-01", lastDay: "2026-11-29", salary: "", probation: "", timing: "8 to 2" })
    ).toEqual({ name: "Dev", "school name": "Sunrise", post: "TGT", "joining date": "1 April 2024", "last working day": "29 November 2026", salary: "", probation: "", timing: "8 to 2", "employee code": "" });
  });
});
