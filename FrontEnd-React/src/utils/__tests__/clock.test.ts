import { describe, expect, it } from "vitest";
import { clock12, readClock, span12 } from "../clock";

/** Times are shown with AM and PM everywhere (2026-12-12, owner: "13:00 14:00 nahi, 12 hrs wala"); saved ones stay "13:00". */
describe("a time as people read it", () => {
  it("says AM and PM, noon and midnight right", () => {
    expect(["00:05", "08:30", "11:59", "12:00", "12:30", "13:00", "14:20", "23:45"].map(clock12)).toEqual(["12:05 AM", "8:30 AM", "11:59 AM", "12:00 PM", "12:30 PM", "1:00 PM", "2:20 PM", "11:45 PM"]);
  });
  it("leaves what is not a time alone, and one already said", () => {
    expect([clock12(""), clock12("–"), clock12("8:30 AM")]).toEqual(["", "–", "8:30 AM"]);
  });
  it("says from and to", () => {
    expect(span12({ start: "11:40", end: "12:20" })).toBe("11:40 AM to 12:20 PM");
    expect(span12({ start: "08:30", end: "14:20" }, "–")).toBe("8:30 AM–2:20 PM");
  });
});

describe("a typed time", () => {
  it("is read with AM or PM, with a dot, without minutes, or on the 24-hour clock", () => {
    expect(["1:30 PM", "1:30pm", "1.30 p.m.", "1 pm", "13:30", "1330", "8:30 am", "12:15 am", "12 pm", "0830"].map(readClock)).toEqual(["13:30", "13:30", "13:30", "13:00", "13:30", "13:30", "08:30", "00:15", "12:00", "08:30"]);
  });
  it("from 1 to 6 with no AM or PM is the afternoon; 7 to 12 is as it stands; 01:30 is as it stands", () => {
    expect(["1:30", "2:20", "6:00", "7:30", "9:00", "12:30", "01:30"].map(readClock)).toEqual(["13:30", "14:20", "18:00", "07:30", "09:00", "12:30", "01:30"]);
  });
  it("is nothing while it is half typed or cannot be", () => {
    expect(["", "1", "1:3", "8:30 A", "25:00", "13:00 pm", "0 am", "8:75", "lunch"].map(readClock)).toEqual(Array(9).fill(null));
  });
});
