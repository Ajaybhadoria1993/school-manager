import { STATES } from "../constants/schoolOptions";
import type { AddressValues, GeoPoint, GooglePart } from "../types/location";

const FIELDS = ["addressLine1", "addressLine2", "city", "district", "division", "state", "pincode"] as const;

const plain = (name: string) => name.toLowerCase().replace(/&/g, "and").replace(/[^a-z]/g, "");

/** The form's state for Google's name of it; "" when it is none of the form's. */
function stateNamed(name: string): string {
  const wanted = plain(name);
  if (!wanted) return "";
  return STATES.find((state) => plain(state) === wanted) ?? STATES.find((state) => wanted.includes(plain(state))) ?? "";
}

/**
 * The address boxes from the parts of a Google address. In India, Google's level 2 is usually the division ("Indore Division") and
 * level 3 the district; where there are no divisions, level 2 is the district. Only boxes Google had something for are returned.
 */
export function addressFromParts(parts: GooglePart[]): Partial<AddressValues> {
  // The first part of each kind wins: the parts of the most exact result come first.
  const first = (type: string) => parts.find((p) => p.types.includes(type))?.text.trim() ?? "";
  const unique = (names: string[]) => names.filter((name, i) => name && names.findIndex((other) => plain(other) === plain(name)) === i);

  const level2 = first("administrative_area_level_2");
  const level3 = first("administrative_area_level_3");
  const isDivision = /\bdivision\b/i.test(level2);
  const division = isDivision ? level2.replace(/\s*\bdivision\b/i, "").trim() : "";
  const district = (level3 || (isDivision ? "" : level2)).replace(/\s*\bdistrict\b/i, "").trim();
  const city = first("locality") || first("postal_town") || district;

  const street = unique([first("premise"), first("subpremise"), first("street_number"), first("route")]);
  const area = unique([first("landmark"), first("neighborhood"), first("sublocality_level_3"), first("sublocality_level_2"), first("sublocality_level_1") || first("sublocality")]).filter(
    (name) => !street.includes(name) && plain(name) !== plain(city)
  );
  // A place with no street (usual in smaller towns): its area is the street line.
  const line1 = street.length > 0 ? street.join(", ") : (area.shift() ?? "");
  const pincode = first("postal_code").replace(/\s/g, "");

  const found: AddressValues = {
    addressLine1: line1.slice(0, 200),
    addressLine2: area.join(", ").slice(0, 200),
    city: city.slice(0, 80),
    district: district.slice(0, 80),
    division: division.slice(0, 80),
    state: stateNamed(first("administrative_area_level_1")),
    pincode: /^\d{6}$/.test(pincode) ? pincode : "",
  };
  return Object.fromEntries(Object.entries(found).filter(([, value]) => value !== ""));
}

/**
 * What a newly chosen place changes in the boxes. `auto` is what the map itself put there before. A new place (a search result, "Use my
 * location") fills every box Google knows (`replace`); moving the pin only changes boxes that are empty or still hold what the map wrote,
 * so words typed by hand are kept. A box the map had filled is emptied when the new place has nothing for it.
 */
export function mergeAddress(current: AddressValues, found: Partial<AddressValues>, auto: Partial<AddressValues>, replace: boolean): { patch: Partial<AddressValues>; auto: Partial<AddressValues> } {
  const patch: Partial<AddressValues> = {};
  const wrote: Partial<AddressValues> = { ...auto };
  for (const field of FIELDS) {
    const next = found[field] ?? "";
    const fromMap = current[field] === "" || current[field] === auto[field];
    if (next ? !(replace || fromMap) : !(auto[field] && current[field] === auto[field])) continue;
    wrote[field] = next;
    if (next !== current[field]) patch[field] = next;
  }
  return { patch, auto: wrote };
}

/** The pin the boxes hold; null when there is none. */
export function readPoint(latitude: string | undefined, longitude: string | undefined): GeoPoint | null {
  if (!latitude?.trim() || !longitude?.trim()) return null;
  const lat = Number(latitude);
  const lng = Number(longitude);
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

export const mapsLink = (point: GeoPoint) => `https://www.google.com/maps/search/?api=1&query=${point.lat},${point.lng}`;
