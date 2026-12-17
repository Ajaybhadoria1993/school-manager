import { describe, expect, it } from "vitest";
import type { AddressValues } from "../../types/location";
import { addressFromParts, mapsLink, mergeAddress, readPoint } from "../placeAddress";

const part = (type: string, text: string) => ({ types: [type], text });
const EMPTY: AddressValues = { addressLine1: "", addressLine2: "", city: "", district: "", division: "", state: "", pincode: "" };

/** A place in Bhopal as Google describes it: level 2 is the division, level 3 the district. */
const BHOPAL = [
  part("premise", "12"),
  part("route", "Hoshangabad Road"),
  part("sublocality_level_1", "Arera Colony"),
  part("locality", "Bhopal"),
  part("administrative_area_level_3", "Bhopal District"),
  part("administrative_area_level_2", "Bhopal Division"),
  part("administrative_area_level_1", "Madhya Pradesh"),
  part("postal_code", "462 016"),
];

describe("address from a Google place", () => {
  it("fills every box an Indian address has", () => {
    expect(addressFromParts(BHOPAL)).toEqual({
      addressLine1: "12, Hoshangabad Road",
      addressLine2: "Arera Colony",
      city: "Bhopal",
      district: "Bhopal",
      division: "Bhopal",
      state: "Madhya Pradesh",
      pincode: "462016",
    });
  });

  it("uses the area as the street line where there is no street, and level 2 as the district where there is no division", () => {
    const found = addressFromParts([part("sublocality_level_1", "Vijay Nagar"), part("locality", "Jaipur"), part("administrative_area_level_2", "Jaipur District"), part("administrative_area_level_1", "Rajasthan")]);
    expect(found).toEqual({ addressLine1: "Vijay Nagar", city: "Jaipur", district: "Jaipur", state: "Rajasthan" });
  });

  it("knows a state Google writes differently, and leaves out one that is not in the list", () => {
    expect(addressFromParts([part("administrative_area_level_1", "Jammu & Kashmir")]).state).toBe("Jammu and Kashmir");
    expect(addressFromParts([part("administrative_area_level_1", "Sindh")])).toEqual({});
  });
});

describe("a place chosen on the map", () => {
  const typed: AddressValues = { ...EMPTY, addressLine1: "Near the old temple", city: "Bhopal" };

  it("fills every box Google knows when a new place is chosen", () => {
    const { patch } = mergeAddress(typed, addressFromParts(BHOPAL), {}, true);
    expect(patch.addressLine1).toBe("12, Hoshangabad Road");
    expect(patch.pincode).toBe("462016");
  });

  it("keeps what was typed by hand when only the pin is moved", () => {
    const { patch } = mergeAddress(typed, addressFromParts(BHOPAL), {}, false);
    expect(patch).not.toHaveProperty("addressLine1");
    expect(patch.district).toBe("Bhopal");
  });

  it("empties a box it had filled when the next place has nothing for it", () => {
    const first = mergeAddress(EMPTY, addressFromParts(BHOPAL), {}, true);
    const now = { ...EMPTY, ...first.patch, city: "Bhopal City" };
    const { patch } = mergeAddress(now, { state: "Madhya Pradesh" }, first.auto, true);
    expect(patch.pincode).toBe("");
    // Changed by hand after the map filled it: left alone.
    expect(patch).not.toHaveProperty("city");
  });
});

describe("the map pin", () => {
  it("is read only when both halves are a real place on earth", () => {
    expect(readPoint("23.2332100", "77.4343000")).toEqual({ lat: 23.23321, lng: 77.4343 });
    expect(readPoint("23.2", "")).toBeNull();
    expect(readPoint(undefined, undefined)).toBeNull();
    expect(readPoint("91", "77")).toBeNull();
    expect(mapsLink({ lat: 23.23321, lng: 77.4343 })).toBe("https://www.google.com/maps/search/?api=1&query=23.23321,77.4343");
  });
});
