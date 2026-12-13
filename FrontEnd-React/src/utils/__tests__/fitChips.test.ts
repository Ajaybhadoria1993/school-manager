import { describe, expect, it } from "vitest";
import { chipsThatFit } from "../fitChips";

describe("how many chips fit in one line", () => {
  const widths = [100, 100, 100, 100];
  it("all of them when there is room, with no place kept for +N more", () => {
    expect(chipsThatFit(widths, 430, 10, 60)).toBe(4);
  });
  it("otherwise as many as leave room for +N more beside them", () => {
    expect(chipsThatFit(widths, 429, 10, 60)).toBe(3);
    expect(chipsThatFit(widths, 390, 10, 60)).toBe(3);
    expect(chipsThatFit(widths, 389, 10, 60)).toBe(2);
  });
  it("always names one, however narrow", () => {
    expect(chipsThatFit(widths, 20, 10, 60)).toBe(1);
    expect(chipsThatFit([], 500, 10, 60)).toBe(0);
  });
});
