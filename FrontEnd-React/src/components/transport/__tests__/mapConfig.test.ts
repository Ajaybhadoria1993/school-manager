import { describe, expect, it } from "vitest";
import { glide } from "../mapConfig";

describe("glide", () => {
  const from = { lat: 10, lng: 20 };
  const to = { lat: 12, lng: 24 };

  it("starts at the old position, ends at the new one, and is halfway at 0.5", () => {
    expect(glide(from, to, 0)).toEqual(from);
    expect(glide(from, to, 1)).toEqual(to);
    expect(glide(from, to, 0.5)).toEqual({ lat: 11, lng: 22 });
  });

  it("never goes past either end", () => {
    expect(glide(from, to, -3)).toEqual(from);
    expect(glide(from, to, 7)).toEqual(to);
  });

  it("jumps to the new position when the progress is not a number", () => {
    expect(glide(from, to, Number.NaN)).toEqual(to);
  });
});
