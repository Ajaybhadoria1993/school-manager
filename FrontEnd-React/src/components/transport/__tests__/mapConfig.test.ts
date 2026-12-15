import { describe, expect, it } from "vitest";
import { glide, mapProviderOf } from "../mapConfig";

describe("mapProviderOf", () => {
  it("uses Google when there is a key and Google has not refused it", () => {
    expect(mapProviderOf("AIza-key", false)).toBe("google");
  });

  it("falls back to Leaflet with no key, or a key of only spaces", () => {
    expect(mapProviderOf("", false)).toBe("leaflet");
    expect(mapProviderOf("   ", false)).toBe("leaflet");
  });

  it("falls back to Leaflet once Google has refused the key", () => {
    expect(mapProviderOf("AIza-key", true)).toBe("leaflet");
  });
});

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
